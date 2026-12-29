import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { getConfigDir, getInstallDir } from "@grok-edge-mcp/shared/node";
import { isBridgeHealthy } from "./health.js";
import { isUserServiceInstalled, restartUserService, startUserService } from "./service.js";
import { isPidAlive, readPid } from "./status.js";

export function resolveBridgeEntry(): { command: string; args: string[] } {
  const installDir = getInstallDir();
  const installedCli = path.join(installDir, "cli.mjs");
  if (existsSync(installedCli)) {
    return { command: process.execPath, args: [installedCli, "start"] };
  }

  const here = path.dirname(fileURLToPath(import.meta.url));
  const bundledCli = path.join(here, "cli.mjs");
  if (existsSync(bundledCli)) {
    return { command: process.execPath, args: [bundledCli, "start"] };
  }

  const siblingCli = path.join(here, "cli.js");
  if (existsSync(siblingCli)) {
    return { command: process.execPath, args: [siblingCli, "start"] };
  }

  return { command: process.execPath, args: [path.join(here, "cli.js"), "start"] };
}

export async function stopBridgeProcess(configDir = getConfigDir()): Promise<void> {
  const pid = await readPid(configDir);
  if (!pid || !isPidAlive(pid) || pid === process.pid) {
    return;
  }
  try {
    process.kill(pid, "SIGTERM");
  } catch {
    return;
  }
  const started = Date.now();
  while (Date.now() - started < 4000) {
    if (!isPidAlive(pid)) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  try {
    process.kill(pid, "SIGKILL");
  } catch {
    // Process already exited.
  }
}

export async function startBridgeDetached(): Promise<void> {
  const entry = resolveBridgeEntry();
  const child = spawn(entry.command, entry.args, {
    detached: true,
    stdio: "ignore",
    env: process.env,
    windowsHide: true,
  });
  child.unref();
}

async function waitForHealth(configDir: string, timeoutMs: number): Promise<boolean> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (await isBridgeHealthy(configDir)) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  return isBridgeHealthy(configDir);
}

export async function claimForegroundOwnership(configDir = getConfigDir()): Promise<void> {
  if (await isBridgeHealthy(configDir)) {
    await stopBridgeProcess(configDir);
  }
  const started = Date.now();
  while (Date.now() - started < 4000) {
    if (!(await isBridgeHealthy(configDir))) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

export async function ensureBridgeRunning(configDir = getConfigDir(), timeoutMs = 8000): Promise<boolean> {
  if (await isBridgeHealthy(configDir)) {
    return true;
  }

  if (isUserServiceInstalled()) {
    await startUserService();
    return waitForHealth(configDir, timeoutMs);
  }

  await startBridgeDetached();
  return waitForHealth(configDir, timeoutMs);
}

export async function restartBridge(configDir = getConfigDir()): Promise<boolean> {
  if (isUserServiceInstalled()) {
    await stopBridgeProcess(configDir);
    await restartUserService();
    return waitForHealth(configDir, 8000);
  }
  await stopBridgeProcess(configDir);
  return ensureBridgeRunning(configDir);
}
