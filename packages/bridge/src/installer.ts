import { cp, mkdir, rm, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  getConfigDir,
  getInstallDir,
  PRODUCT_DISPLAY_NAME,
  PRODUCT_VERSION,
} from "@grok-edge-mcp/shared/node";
import { loadOrCreateConfig } from "./config.js";
import { ensureBridgeRunning, stopBridgeProcess } from "./daemon.js";
import { copyIfPresent, installNativeHostManifest, uninstallNativeHostManifest, writeNativeHostLauncher } from "./native-manifest.js";
import { installUserService, uninstallUserService } from "./service.js";

export interface InstallOptions {
  fromDir?: string;
  skipService?: boolean;
}

function hereDir(): string {
  return path.dirname(fileURLToPath(import.meta.url));
}

function findBundleFile(fromDir: string | undefined, name: string): string {
  const candidates = [
    fromDir ? path.join(fromDir, name) : "",
    fromDir ? path.join(fromDir, "packages", "bridge", "dist", "bundle", name) : "",
    path.join(hereDir(), "bundle", name),
    path.join(hereDir(), name),
    path.join(process.cwd(), "packages", "bridge", "dist", "bundle", name),
  ].filter(Boolean);
  const match = candidates.find((candidate) => existsSync(candidate));
  if (!match) {
    throw new Error(`Missing ${name}. Run yarn build before installing.`);
  }
  return match;
}

function findExtensionDir(fromDir: string | undefined): string | undefined {
  const candidates = [
    fromDir ? path.join(fromDir, "extension") : "",
    fromDir ? path.join(fromDir, "packages", "extension", "dist") : "",
    path.join(process.cwd(), "packages", "extension", "dist"),
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(path.join(candidate, "manifest.json")));
}

export async function installBridge(options: InstallOptions = {}): Promise<{
  installDir: string;
  extensionDir: string;
  service: string;
}> {
  const installDir = getInstallDir();
  await mkdir(installDir, { recursive: true });

  const cliSource = findBundleFile(options.fromDir, "cli.mjs");
  const hostSource = findBundleFile(options.fromDir, "native-host.mjs");
  await copyIfPresent(cliSource, path.join(installDir, "cli.mjs"));
  await copyIfPresent(hostSource, path.join(installDir, "native-host.mjs"));

  const exeSource = findOptional(options.fromDir, "native-host.exe");
  if (exeSource) {
    await copyIfPresent(exeSource, path.join(installDir, "native-host.exe"));
  }

  const extensionSource = findExtensionDir(options.fromDir);
  const extensionDir = path.join(installDir, "extension");
  if (extensionSource) {
    await rm(extensionDir, { recursive: true, force: true });
    await cp(extensionSource, extensionDir, { recursive: true });
  }

  await stopBridgeProcess();
  await loadOrCreateConfig();

  const launcher = await writeNativeHostLauncher({
    installDir,
    nodePath: process.execPath,
    scriptPath: path.join(installDir, "native-host.mjs"),
  });
  await installNativeHostManifest({
    hostPath: launcher,
    manifestCopyPath: path.join(installDir, "native-host.json"),
  });

  let service = "detached";
  if (!options.skipService) {
    service = await installUserService({
      installDir,
      nodePath: process.execPath,
      cliPath: path.join(installDir, "cli.mjs"),
    });
  }

  const running = await ensureBridgeRunning();
  if (!running) {
    throw new Error("Installed the bridge, but it did not start. Open the Edge extension and click Start bridge.");
  }

  await writeFile(
    path.join(installDir, "INSTALL.txt"),
    `${PRODUCT_DISPLAY_NAME} ${PRODUCT_VERSION}\nLoad the unpacked extension from:\n${extensionDir}\n`,
    "utf8",
  );

  return { installDir, extensionDir, service };
}

export async function uninstallBridge(options: { purgeConfig?: boolean } = {}): Promise<void> {
  await uninstallUserService();
  await stopBridgeProcess();
  const installDir = getInstallDir();
  await uninstallNativeHostManifest(path.join(installDir, "native-host.json"));
  await rm(installDir, { recursive: true, force: true });
  if (options.purgeConfig) {
    await rm(getConfigDir(), { recursive: true, force: true });
  }
}

function findOptional(fromDir: string | undefined, name: string): string | undefined {
  const candidates = [
    fromDir ? path.join(fromDir, name) : "",
    path.join(hereDir(), "bundle", name),
    path.join(hereDir(), name),
    path.join(process.cwd(), "packages", "bridge", "dist", "bundle", name),
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate));
}
