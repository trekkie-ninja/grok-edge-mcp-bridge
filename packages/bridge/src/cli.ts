#!/usr/bin/env node
import { getConfigDir, getConfigFilePath, PRODUCT_VERSION } from "@grok-edge-mcp/shared/node";
import { loadOrCreateConfig } from "./config.js";
import { claimForegroundOwnership, ensureBridgeRunning, restartBridge } from "./daemon.js";
import { isBridgeHealthy } from "./health.js";
import { installBridge, uninstallBridge } from "./installer.js";
import { runNativeHost } from "./native-host.js";
import { getPublicStatus } from "./pairing.js";
import { startBridge } from "./runtime.js";

interface CliArgs {
  command: string;
  host?: string;
  wsPort?: number;
  mcpPort?: number;
  noTailscale: boolean;
  tailscale: boolean;
  fromDir?: string;
  skipService: boolean;
  purgeConfig: boolean;
  managed: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = {
    command: "start",
    noTailscale: false,
    tailscale: false,
    skipService: false,
    purgeConfig: false,
    managed: process.env.GROK_EDGE_MCP_MANAGED === "1",
  };
  const rest = [...argv];
  if (rest[0] && !rest[0].startsWith("-")) {
    args.command = rest.shift() ?? "start";
  }
  while (rest.length > 0) {
    const flag = rest.shift();
    if (flag === "--host") {
      const host = rest.shift();
      if (host) {
        args.host = host;
      }
    } else if (flag === "--ws-port") {
      args.wsPort = Number(rest.shift());
    } else if (flag === "--mcp-port") {
      args.mcpPort = Number(rest.shift());
    } else if (flag === "--no-tailscale") {
      args.noTailscale = true;
    } else if (flag === "--tailscale") {
      args.tailscale = true;
    } else if (flag === "--from") {
      const fromDir = rest.shift();
      if (fromDir) {
        args.fromDir = fromDir;
      }
    } else if (flag === "--skip-service") {
      args.skipService = true;
    } else if (flag === "--purge-config") {
      args.purgeConfig = true;
    } else if (flag === "--managed") {
      args.managed = true;
    } else if (flag === "--help" || flag === "-h") {
      args.command = "help";
    } else if (flag === "--version" || flag === "-v") {
      args.command = "version";
    }
  }
  return args;
}

function printHelp(): void {
  console.log(`grok-edge-mcp-bridge ${PRODUCT_VERSION}

Usage:
  grok-edge-mcp-bridge install [--from <dir>]
  grok-edge-mcp-bridge uninstall [--purge-config]
  grok-edge-mcp-bridge start [--host <ip>] [--ws-port <n>] [--mcp-port <n>] [--no-tailscale]
  grok-edge-mcp-bridge ensure
  grok-edge-mcp-bridge restart
  grok-edge-mcp-bridge status
  grok-edge-mcp-bridge token
  grok-edge-mcp-bridge doctor
  grok-edge-mcp-bridge native-host

Normal use does not need these commands. Double-click the installer, then use the Edge extension.
The WebSocket server always binds to 127.0.0.1.
The MCP Streamable HTTP endpoint binds to 127.0.0.1 by default.
Opt in to Tailscale from Settings, or pass --host to override.
`);
}

async function main(): Promise<void> {
  const args = parseArgs(process.argv.slice(2));

  if (args.command === "help") {
    printHelp();
    return;
  }
  if (args.command === "version") {
    console.log(PRODUCT_VERSION);
    return;
  }
  if (args.command === "native-host") {
    await runNativeHost();
    return;
  }

  if (args.command === "install") {
    const installOptions: { fromDir?: string; skipService?: boolean } = {};
    if (args.fromDir) {
      installOptions.fromDir = args.fromDir;
    }
    if (args.skipService) {
      installOptions.skipService = true;
    }
    const result = await installBridge(installOptions);
    console.log(`Installed ${PRODUCT_VERSION}`);
    console.log(`App files:  ${result.installDir}`);
    console.log(`Extension:  ${result.extensionDir}`);
    console.log(`Autostart:  ${result.service}`);
    console.log("Load or reload the Edge extension from the Extension folder above.");
    return;
  }

  if (args.command === "uninstall") {
    await uninstallBridge({ purgeConfig: args.purgeConfig });
    console.log("Uninstalled Grok Edge MCP Bridge.");
    return;
  }

  if (args.command === "ensure") {
    const running = await ensureBridgeRunning();
    if (!running) {
      throw new Error("The bridge did not start.");
    }
    const status = await getPublicStatus();
    console.log(`Bridge running at ${status.mcpUrl}`);
    return;
  }

  if (args.command === "restart") {
    const running = await restartBridge();
    if (!running) {
      throw new Error("The bridge did not restart.");
    }
    return;
  }

  if (args.command === "status") {
    const status = await getPublicStatus();
    console.log(JSON.stringify(status, null, 2));
    return;
  }

  if (args.command === "token" || args.command === "doctor") {
    const config = await loadOrCreateConfig();
    console.log(`Config directory: ${getConfigDir()}`);
    console.log(`Config file:      ${getConfigFilePath()}`);
    console.log(`Extension token:  ${config.extensionToken}`);
    console.log(`MCP token:        ${config.mcpToken}`);
    console.log(`WebSocket:        ws://127.0.0.1:${config.wsPort}`);
    console.log(`MCP default port: ${config.mcpPort}`);
    if (args.command === "doctor") {
      const bridge = await startBridge({ wsPort: 0, mcpPort: 0 });
      console.log(`Doctor bind check: MCP ${bridge.mcpHost}:${bridge.mcpPort} (${bridge.mcpHostSource})`);
      await bridge.close();
    }
    return;
  }

  if (args.command !== "start") {
    printHelp();
    process.exitCode = 1;
    return;
  }

  if (await isBridgeHealthy()) {
    if (!args.managed) {
      const status = await getPublicStatus();
      console.log(`grok-edge-mcp-bridge ${PRODUCT_VERSION} is already running`);
      console.log(`MCP:        ${status.mcpUrl}`);
      return;
    }
    console.log("Taking over a bridge process that is not owned by this service.");
    await claimForegroundOwnership();
  }

  const startOptions: {
    host?: string;
    wsPort?: number;
    mcpPort?: number;
    preferTailscale?: boolean;
  } = {};
  if (args.noTailscale) {
    startOptions.preferTailscale = false;
  } else if (args.tailscale) {
    startOptions.preferTailscale = true;
  }
  if (args.host) {
    startOptions.host = args.host;
  }
  if (args.wsPort) {
    startOptions.wsPort = args.wsPort;
  }
  if (args.mcpPort) {
    startOptions.mcpPort = args.mcpPort;
  }
  const bridge = await startBridge(startOptions);

  console.log(`grok-edge-mcp-bridge ${PRODUCT_VERSION}`);
  console.log(`Config:     ${bridge.configDir}`);
  console.log(`Extension:  ws://${bridge.wsHost}:${bridge.wsPort}`);
  console.log(`MCP:        http://${bridge.mcpHost}:${bridge.mcpPort}/mcp (${bridge.mcpHostSource})`);
  console.log("Pair the Edge extension from the popup. Tokens stay in the local config directory.");
  console.log("MCP clients must send Authorization: Bearer <mcp token>.");

  const shutdown = async () => {
    await bridge.close();
    process.exit(0);
  };
  process.on("SIGINT", () => {
    void shutdown();
  });
  process.on("SIGTERM", () => {
    void shutdown();
  });
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
