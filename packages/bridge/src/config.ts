import { chmod, mkdir, readFile, writeFile } from "node:fs/promises";
import { existsSync } from "node:fs";
import {
  generateBearerToken,
  getAuditLogPath,
  getConfigDir,
  getConfigFilePath,
  MCP_DEFAULT_PORT,
  WS_DEFAULT_PORT,
} from "@grok-edge-mcp/shared/node";

export interface BridgeConfig {
  extensionToken: string;
  mcpToken: string;
  wsPort: number;
  mcpPort: number;
  createdAt: string;
}

export async function restrictPathPermissions(target: string, mode: number): Promise<void> {
  try {
    await chmod(target, mode);
  } catch {
    // Windows chmod is best-effort; NTFS ACLs inherit from the user profile.
  }
}

export async function loadOrCreateConfig(configDir = getConfigDir()): Promise<BridgeConfig> {
  await mkdir(configDir, { recursive: true });
  await restrictPathPermissions(configDir, 0o700);

  const file = getConfigFilePath({ env: { ...process.env, GROK_EDGE_MCP_HOME: configDir } });
  if (existsSync(file)) {
    const parsed = JSON.parse(await readFile(file, "utf8")) as Partial<BridgeConfig>;
    if (!parsed.extensionToken || !parsed.mcpToken) {
      throw new Error(`Config at ${file} is missing bearer tokens.`);
    }
    return {
      extensionToken: parsed.extensionToken,
      mcpToken: parsed.mcpToken,
      wsPort: parsed.wsPort ?? WS_DEFAULT_PORT,
      mcpPort: parsed.mcpPort ?? MCP_DEFAULT_PORT,
      createdAt: parsed.createdAt ?? new Date().toISOString(),
    };
  }

  const config: BridgeConfig = {
    extensionToken: generateBearerToken(),
    mcpToken: generateBearerToken(),
    wsPort: WS_DEFAULT_PORT,
    mcpPort: MCP_DEFAULT_PORT,
    createdAt: new Date().toISOString(),
  };
  await writeFile(file, `${JSON.stringify(config, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  await restrictPathPermissions(file, 0o600);
  return config;
}

export function auditLogPathFor(configDir: string): string {
  return getAuditLogPath({ env: { ...process.env, GROK_EDGE_MCP_HOME: configDir } });
}
