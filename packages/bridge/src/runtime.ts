import {
  getConfigDir,
  resolveMcpBindHost,
  WS_DEFAULT_HOST,
} from "@grok-edge-mcp/shared/node";
import { AuditLog } from "./audit-log.js";
import { auditLogPathFor, loadOrCreateConfig, type BridgeConfig } from "./config.js";
import { ExtensionHub } from "./hub.js";
import { startMcpHttpServer } from "./mcp.js";

export interface StartBridgeOptions {
  configDir?: string;
  host?: string;
  wsPort?: number;
  mcpPort?: number;
  preferTailscale?: boolean;
}

export interface RunningBridge {
  config: BridgeConfig;
  configDir: string;
  wsHost: string;
  wsPort: number;
  mcpHost: string;
  mcpPort: number;
  mcpHostSource: "explicit" | "tailscale" | "localhost";
  hub: ExtensionHub;
  audit: AuditLog;
  close: () => Promise<void>;
}

export async function startBridge(options: StartBridgeOptions = {}): Promise<RunningBridge> {
  const configDir = options.configDir ?? getConfigDir();
  const config = await loadOrCreateConfig(configDir);
  const audit = new AuditLog(auditLogPathFor(configDir));
  await audit.init();

  const wsPort = options.wsPort ?? config.wsPort;
  const mcpPort = options.mcpPort ?? config.mcpPort;
  const bind = resolveMcpBindHost({
    ...(options.host ? { explicitHost: options.host } : {}),
    ...(options.preferTailscale !== undefined ? { preferTailscale: options.preferTailscale } : {}),
  });

  const hub = new ExtensionHub({
    extensionToken: config.extensionToken,
    host: WS_DEFAULT_HOST,
    port: wsPort,
    audit,
  });
  await hub.start();

  const mcp = await startMcpHttpServer({
    host: bind.host,
    port: mcpPort,
    token: config.mcpToken,
    hub,
  });

  const listening = hub.listeningAddress();

  return {
    config,
    configDir,
    wsHost: WS_DEFAULT_HOST,
    wsPort: listening?.port ?? wsPort,
    mcpHost: mcp.host,
    mcpPort: mcp.port,
    mcpHostSource: bind.source,
    hub,
    audit,
    close: async () => {
      await mcp.close();
      await hub.stop();
    },
  };
}
