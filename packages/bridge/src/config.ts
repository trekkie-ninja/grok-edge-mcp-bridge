import { chmod, mkdir, open, readFile, writeFile } from "node:fs/promises";
import {
  generateBearerToken,
  getAuditLogPath,
  getConfigDir,
  getConfigFilePath,
  MCP_DEFAULT_PORT,
  WS_DEFAULT_PORT,
} from "@grok-edge-mcp/shared/node";

export type BindMode = "auto" | "localhost" | "explicit";

export interface BridgeConfig {
  extensionToken: string;
  mcpToken: string;
  wsPort: number;
  mcpPort: number;
  preferTailscale: boolean;
  bindMode: BindMode;
  mcpHost?: string;
  createdAt: string;
}

export async function restrictPathPermissions(target: string, mode: number): Promise<void> {
  try {
    await chmod(target, mode);
  } catch {
    // Windows chmod is best-effort; NTFS ACLs inherit from the user profile.
  }
}

function configPathFor(configDir: string): string {
  return getConfigFilePath({ env: { ...process.env, GROK_EDGE_MCP_HOME: configDir } });
}

function normalizeConfig(parsed: Partial<BridgeConfig>): BridgeConfig {
  if (!parsed.extensionToken || !parsed.mcpToken) {
    throw new Error("Config is missing bearer tokens.");
  }
  const bindMode: BindMode =
    parsed.bindMode === "localhost" || parsed.bindMode === "explicit" || parsed.bindMode === "auto"
      ? parsed.bindMode
      : parsed.mcpHost
        ? "explicit"
        : parsed.preferTailscale === true
          ? "auto"
          : "localhost";
  const config: BridgeConfig = {
    extensionToken: parsed.extensionToken,
    mcpToken: parsed.mcpToken,
    wsPort: parsed.wsPort ?? WS_DEFAULT_PORT,
    mcpPort: parsed.mcpPort ?? MCP_DEFAULT_PORT,
    preferTailscale: bindMode === "auto",
    bindMode,
    createdAt: parsed.createdAt ?? new Date().toISOString(),
  };
  if (parsed.mcpHost) {
    config.mcpHost = parsed.mcpHost;
  }
  return config;
}

export async function loadOrCreateConfig(configDir = getConfigDir()): Promise<BridgeConfig> {
  await mkdir(configDir, { recursive: true });
  await restrictPathPermissions(configDir, 0o700);

  const file = configPathFor(configDir);
  try {
    const parsed = JSON.parse(await readFile(file, "utf8")) as Partial<BridgeConfig>;
    return normalizeConfig(parsed);
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code !== "ENOENT") {
      if (error instanceof SyntaxError) {
        throw new Error(`Config at ${file} is not valid JSON.`);
      }
      if (error instanceof Error && error.message === "Config is missing bearer tokens.") {
        throw new Error(`Config at ${file} is missing bearer tokens.`);
      }
      throw error;
    }
  }

  const config: BridgeConfig = {
    extensionToken: generateBearerToken(),
    mcpToken: generateBearerToken(),
    wsPort: WS_DEFAULT_PORT,
    mcpPort: MCP_DEFAULT_PORT,
    preferTailscale: false,
    bindMode: "localhost",
    createdAt: new Date().toISOString(),
  };

  try {
    const handle = await open(file, "wx", 0o600);
    try {
      await handle.writeFile(`${JSON.stringify(config, null, 2)}\n`, { encoding: "utf8" });
    } finally {
      await handle.close();
    }
  } catch (error) {
    const code = error && typeof error === "object" && "code" in error ? String(error.code) : "";
    if (code === "EEXIST") {
      return loadOrCreateConfig(configDir);
    }
    throw error;
  }
  await restrictPathPermissions(file, 0o600);
  return config;
}

export async function saveConfig(config: BridgeConfig, configDir = getConfigDir()): Promise<void> {
  await mkdir(configDir, { recursive: true });
  await restrictPathPermissions(configDir, 0o700);
  const file = configPathFor(configDir);
  const normalized = normalizeConfig(config);
  await writeFile(file, `${JSON.stringify(normalized, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  await restrictPathPermissions(file, 0o600);
}

export function auditLogPathFor(configDir: string): string {
  return getAuditLogPath({ env: { ...process.env, GROK_EDGE_MCP_HOME: configDir } });
}
