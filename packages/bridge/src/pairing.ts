import { MCP_PATH, PRODUCT_VERSION, resolveMcpBindHost, WS_DEFAULT_HOST } from "@grok-edge-mcp/shared/node";
import { loadOrCreateConfig, saveConfig, type BindMode, type BridgeConfig } from "./config.js";
import { isBridgeHealthy } from "./health.js";
import { readBridgeStatus } from "./status.js";

export interface PairingInfo {
  extensionToken: string;
  mcpToken: string;
  wsUrl: string;
  mcpUrl: string;
  mcpHost: string;
  mcpPort: number;
  wsPort: number;
  bindMode: BindMode;
  preferTailscale: boolean;
  mcpHostSource: PublicBridgeStatus["mcpHostSource"];
  version: string;
}

export interface PublicBridgeStatus {
  installed: true;
  running: boolean;
  version: string;
  wsUrl: string;
  mcpUrl: string;
  mcpHost: string;
  mcpPort: number;
  wsPort: number;
  bindMode: BindMode;
  mcpHostSource: "explicit" | "tailscale" | "localhost" | "unknown";
}

function mcpUrlFor(config: BridgeConfig, host?: string, port?: number): { host: string; port: number; url: string; source: PublicBridgeStatus["mcpHostSource"] } {
  const resolvedPort = port ?? config.mcpPort;
  if (host) {
    return { host, port: resolvedPort, url: `http://${host}:${resolvedPort}${MCP_PATH}`, source: "unknown" };
  }
  const bind = resolveMcpBindHost({
    ...(config.bindMode === "explicit" && config.mcpHost ? { explicitHost: config.mcpHost } : {}),
    preferTailscale: config.bindMode === "auto",
  });
  return {
    host: bind.host,
    port: resolvedPort,
    url: `http://${bind.host}:${resolvedPort}${MCP_PATH}`,
    source: bind.source,
  };
}

export async function getPairingInfo(configDir?: string): Promise<PairingInfo> {
  const config = await loadOrCreateConfig(configDir);
  const status = await readBridgeStatus(configDir);
  const mcp = mcpUrlFor(config, status?.mcpHost, status?.mcpPort);
  const wsPort = status?.wsPort ?? config.wsPort;
  return {
    extensionToken: config.extensionToken,
    mcpToken: config.mcpToken,
    wsUrl: status?.wsUrl ?? `ws://${WS_DEFAULT_HOST}:${wsPort}`,
    mcpUrl: status?.mcpUrl ?? mcp.url,
    mcpHost: status?.mcpHost ?? mcp.host,
    mcpPort: status?.mcpPort ?? mcp.port,
    wsPort,
    bindMode: config.bindMode,
    preferTailscale: config.preferTailscale,
    mcpHostSource: status?.mcpHostSource ?? mcp.source,
    version: PRODUCT_VERSION,
  };
}

export async function getPublicStatus(configDir?: string): Promise<PublicBridgeStatus> {
  const pairing = await getPairingInfo(configDir);
  const status = await readBridgeStatus(configDir);
  return {
    installed: true,
    running: await isBridgeHealthy(configDir),
    version: pairing.version,
    wsUrl: pairing.wsUrl,
    mcpUrl: pairing.mcpUrl,
    mcpHost: pairing.mcpHost,
    mcpPort: pairing.mcpPort,
    wsPort: pairing.wsPort,
    bindMode: pairing.bindMode,
    mcpHostSource: status?.mcpHostSource ?? "unknown",
  };
}

export async function updateBridgeSettings(
  patch: {
    wsPort?: number;
    mcpPort?: number;
    bindMode?: BindMode;
    mcpHost?: string;
  },
  configDir?: string,
): Promise<BridgeConfig> {
  const config = await loadOrCreateConfig(configDir);
  if (patch.wsPort !== undefined) {
    config.wsPort = patch.wsPort;
  }
  if (patch.mcpPort !== undefined) {
    config.mcpPort = patch.mcpPort;
  }
  if (patch.bindMode !== undefined) {
    config.bindMode = patch.bindMode;
    config.preferTailscale = patch.bindMode === "auto";
  }
  if (patch.mcpHost !== undefined) {
    if (patch.mcpHost.trim() === "") {
      delete config.mcpHost;
    } else {
      config.mcpHost = patch.mcpHost.trim();
    }
  }
  await saveConfig(config, configDir);
  return config;
}
