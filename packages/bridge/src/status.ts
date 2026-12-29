import { readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import { getPidFilePath, getStatusFilePath, PRODUCT_VERSION } from "@grok-edge-mcp/shared/node";
import { restrictPathPermissions } from "./config.js";

export interface BridgeStatusFile {
  pid: number;
  startedAt: string;
  version: string;
  wsHost: string;
  wsPort: number;
  mcpHost: string;
  mcpPort: number;
  mcpHostSource: "explicit" | "tailscale" | "localhost";
  mcpUrl: string;
  wsUrl: string;
}

export async function writeBridgeStatus(status: BridgeStatusFile, configDir?: string): Promise<void> {
  const options = configDir ? { env: { ...process.env, GROK_EDGE_MCP_HOME: configDir } } : {};
  const statusPath = getStatusFilePath(options);
  const pidPath = getPidFilePath(options);
  await writeFile(statusPath, `${JSON.stringify(status, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  await writeFile(pidPath, `${status.pid}\n`, { encoding: "utf8", mode: 0o600 });
  await restrictPathPermissions(statusPath, 0o600);
  await restrictPathPermissions(pidPath, 0o600);
}

export async function readBridgeStatus(configDir?: string): Promise<BridgeStatusFile | undefined> {
  const options = configDir ? { env: { ...process.env, GROK_EDGE_MCP_HOME: configDir } } : {};
  const statusPath = getStatusFilePath(options);
  if (!existsSync(statusPath)) {
    return undefined;
  }
  try {
    return JSON.parse(await readFile(statusPath, "utf8")) as BridgeStatusFile;
  } catch {
    return undefined;
  }
}

export async function readPid(configDir?: string): Promise<number | undefined> {
  const options = configDir ? { env: { ...process.env, GROK_EDGE_MCP_HOME: configDir } } : {};
  const pidPath = getPidFilePath(options);
  if (!existsSync(pidPath)) {
    return undefined;
  }
  const raw = (await readFile(pidPath, "utf8")).trim();
  const pid = Number(raw);
  return Number.isInteger(pid) && pid > 0 ? pid : undefined;
}

export function isPidAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

export function defaultStatus(partial: Omit<BridgeStatusFile, "version" | "startedAt" | "pid"> & { pid?: number }): BridgeStatusFile {
  return {
    pid: partial.pid ?? process.pid,
    startedAt: new Date().toISOString(),
    version: PRODUCT_VERSION,
    wsHost: partial.wsHost,
    wsPort: partial.wsPort,
    mcpHost: partial.mcpHost,
    mcpPort: partial.mcpPort,
    mcpHostSource: partial.mcpHostSource,
    mcpUrl: partial.mcpUrl,
    wsUrl: partial.wsUrl,
  };
}
