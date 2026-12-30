import { mkdir, writeFile, unlink, copyFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import {
  allowedExtensionIds,
  NATIVE_HOST_NAME,
  PRODUCT_DISPLAY_NAME,
} from "@grok-edge-mcp/shared/node";

export function nativeHostManifest(
  hostPath: string,
  extensionIds: string[] = allowedExtensionIds(process.env),
): Record<string, unknown> {
  return {
    name: NATIVE_HOST_NAME,
    description: `${PRODUCT_DISPLAY_NAME} native host`,
    path: hostPath,
    type: "stdio",
    allowed_origins: extensionIds.map((id) => `chrome-extension://${id}/`),
  };
}

export function linuxNativeMessagingDirs(homedir = os.homedir()): string[] {
  return [
    path.join(homedir, ".config", "microsoft-edge", "NativeMessagingHosts"),
    path.join(homedir, ".config", "microsoft-edge-beta", "NativeMessagingHosts"),
    path.join(homedir, ".config", "microsoft-edge-dev", "NativeMessagingHosts"),
    path.join(homedir, ".config", "microsoft-edge-canary", "NativeMessagingHosts"),
    path.join(homedir, ".config", "google-chrome", "NativeMessagingHosts"),
    path.join(homedir, ".config", "chromium", "NativeMessagingHosts"),
  ];
}

export function macNativeMessagingDirs(homedir = os.homedir()): string[] {
  const base = path.join(homedir, "Library", "Application Support");
  return [
    path.join(base, "Microsoft Edge", "NativeMessagingHosts"),
    path.join(base, "Microsoft Edge Beta", "NativeMessagingHosts"),
    path.join(base, "Microsoft Edge Dev", "NativeMessagingHosts"),
    path.join(base, "Microsoft Edge Canary", "NativeMessagingHosts"),
    path.join(base, "Google", "Chrome", "NativeMessagingHosts"),
    path.join(base, "Chromium", "NativeMessagingHosts"),
  ];
}

export async function installNativeHostManifest(options: {
  hostPath: string;
  manifestCopyPath: string;
  extensionIds?: string[];
}): Promise<void> {
  const manifest = nativeHostManifest(options.hostPath, options.extensionIds);
  const body = `${JSON.stringify(manifest, null, 2)}\n`;
  await mkdir(path.dirname(options.manifestCopyPath), { recursive: true });
  await writeFile(options.manifestCopyPath, body, "utf8");

  if (process.platform === "win32") {
    for (const hive of [
      `HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\${NATIVE_HOST_NAME}`,
      `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${NATIVE_HOST_NAME}`,
    ]) {
      spawnSync("reg", ["add", hive, "/ve", "/t", "REG_SZ", "/d", options.manifestCopyPath, "/f"], { encoding: "utf8" });
    }
    return;
  }

  const dirs = process.platform === "darwin" ? macNativeMessagingDirs() : linuxNativeMessagingDirs();
  for (const dir of dirs) {
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, `${NATIVE_HOST_NAME}.json`), body, "utf8");
  }
}

export async function uninstallNativeHostManifest(manifestCopyPath: string): Promise<void> {
  if (process.platform === "win32") {
    for (const hive of [
      `HKCU\\Software\\Microsoft\\Edge\\NativeMessagingHosts\\${NATIVE_HOST_NAME}`,
      `HKCU\\Software\\Google\\Chrome\\NativeMessagingHosts\\${NATIVE_HOST_NAME}`,
    ]) {
      spawnSync("reg", ["delete", hive, "/f"], { encoding: "utf8" });
    }
  } else {
    const dirs = process.platform === "darwin" ? macNativeMessagingDirs() : linuxNativeMessagingDirs();
    for (const dir of dirs) {
      const file = path.join(dir, `${NATIVE_HOST_NAME}.json`);
      if (existsSync(file)) {
        await unlink(file);
      }
    }
  }
  if (existsSync(manifestCopyPath)) {
    await unlink(manifestCopyPath);
  }
}

export async function writeNativeHostLauncher(options: {
  installDir: string;
  nodePath: string;
  scriptPath: string;
}): Promise<string> {
  if (process.platform === "win32") {
    const cmdPath = path.join(options.installDir, "native-host.cmd");
    const cmd = `@echo off\r\n"${options.nodePath}" "${options.scriptPath}" %*\r\n`;
    await writeFile(cmdPath, cmd, "utf8");
    const exeCandidate = path.join(options.installDir, "native-host.exe");
    if (existsSync(exeCandidate)) {
      return exeCandidate;
    }
    return cmdPath;
  }

  const launcher = path.join(options.installDir, "native-host");
  const script = `#!/bin/sh
exec "${options.nodePath}" "${options.scriptPath}" "$@"
`;
  await writeFile(launcher, script, { encoding: "utf8", mode: 0o755 });
  return launcher;
}

export async function copyIfPresent(from: string, to: string): Promise<boolean> {
  if (!existsSync(from)) {
    return false;
  }
  await mkdir(path.dirname(to), { recursive: true });
  await copyFile(from, to);
  return true;
}
