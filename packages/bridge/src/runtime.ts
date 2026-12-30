import { unlink } from "node:fs/promises";
import {
  getConfigDir,
  getPidFilePath,
  getStatusFilePath,
  MCP_PATH,
  resolveMcpBindHost,
  WS_DEFAULT_HOST,
} from "@grok-edge-mcp/shared/node";
import { AuditLog } from "./audit-log.js";
import { auditLogPathFor, loadOrCreateConfig, type BridgeConfig } from "./config.js";
import { isBridgeHealthy } from "./health.js";
import { ExtensionHub } from "./hub.js";
import { startMcpHttpServer } from "./mcp.js";
import { defaultStatus, writeBridgeStatus } from "./status.js";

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

function bindFromConfig(
  config: BridgeConfig,
  options: StartBridgeOptions,
): { host?: string; preferTailscale: boolean } {
  if (options.host) {
    return { host: options.host, preferTailscale: false };
  }
  if (options.preferTailscale === false || config.bindMode === "localhost") {
    return { preferTailscale: false };
  }
  if (config.bindMode === "explicit" && config.mcpHost) {
    return { host: config.mcpHost, preferTailscale: false };
  }
  if (options.preferTailscale === true) {
    return { preferTailscale: true };
  }
  return { preferTailscale: config.bindMode === "auto" || config.preferTailscale };
}

export async function startBridge(options: StartBridgeOptions = {}): Promise<RunningBridge> {
  const configDir = options.configDir ?? getConfigDir();
  const requestedWsPort = options.wsPort;
  const requestedMcpPort = options.mcpPort;
  if (requestedWsPort !== 0 && requestedMcpPort !== 0 && (await isBridgeHealthy(configDir))) {
    throw new Error("The bridge is already running.");
  }

  const config = await loadOrCreateConfig(configDir);
  const audit = new AuditLog(auditLogPathFor(configDir));
  await audit.init();

  const wsPort = options.wsPort ?? config.wsPort;
  const mcpPort = options.mcpPort ?? config.mcpPort;
  const bindOptions = bindFromConfig(config, options);
  const bind = resolveMcpBindHost({
    ...(bindOptions.host ? { explicitHost: bindOptions.host } : {}),
    preferTailscale: bindOptions.preferTailscale,
  });

  const hub = new ExtensionHub({
    extensionToken: config.extensionToken,
    host: WS_DEFAULT_HOST,
    port: wsPort,
    audit,
  });
  await hub.start();

  let mcp = await startMcpHttpServer({
    host: bind.host,
    port: mcpPort,
    token: config.mcpToken,
    hub,
  });

  const listening = hub.listeningAddress();
  const actualWsPort = listening?.port ?? wsPort;

  const persistStatus = async (
    host: string,
    port: number,
    source: "explicit" | "tailscale" | "localhost",
  ): Promise<void> => {
    await writeBridgeStatus(
      defaultStatus({
        wsHost: WS_DEFAULT_HOST,
        wsPort: actualWsPort,
        mcpHost: host,
        mcpPort: port,
        mcpHostSource: source,
        mcpUrl: `http://${host}:${port}${MCP_PATH}`,
        wsUrl: `ws://${WS_DEFAULT_HOST}:${actualWsPort}`,
      }),
      configDir,
    );
  };

  await persistStatus(mcp.host, mcp.port, bind.source);

  let currentBind = bind;
  let rebinding = false;
  const rebindMcp = async (): Promise<void> => {
    if (rebinding) {
      return;
    }
    const next = resolveMcpBindHost({ preferTailscale: true });
    if (next.host === currentBind.host) {
      return;
    }
    rebinding = true;
    const previous = currentBind;
    const previousServer = mcp;
    try {
      await previousServer.close();
      mcp = await startMcpHttpServer({
        host: next.host,
        port: mcpPort,
        token: config.mcpToken,
        hub,
      });
      currentBind = next;
      await persistStatus(mcp.host, mcp.port, next.source);
    } catch {
      try {
        mcp = await startMcpHttpServer({
          host: previous.host,
          port: mcpPort,
          token: config.mcpToken,
          hub,
        });
        currentBind = previous;
        await persistStatus(mcp.host, mcp.port, previous.source);
      } catch {
        // The next watcher tick retries the bind.
      }
    } finally {
      rebinding = false;
    }
  };
  const watchTailscale =
    bindOptions.preferTailscale && !bindOptions.host
      ? setInterval(() => {
          void rebindMcp();
        }, 5_000)
      : undefined;

  return {
    config,
    configDir,
    wsHost: WS_DEFAULT_HOST,
    wsPort: actualWsPort,
    mcpHost: mcp.host,
    mcpPort: mcp.port,
    mcpHostSource: bind.source,
    hub,
    audit,
    close: async () => {
      if (watchTailscale) {
        clearInterval(watchTailscale);
      }
      await mcp.close();
      await hub.stop();
      const pathOptions = { env: { ...process.env, GROK_EDGE_MCP_HOME: configDir } };
      await unlink(getPidFilePath(pathOptions)).catch(() => undefined);
      await unlink(getStatusFilePath(pathOptions)).catch(() => undefined);
    },
  };
}
