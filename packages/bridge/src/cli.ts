#!/usr/bin/env node
import { getConfigDir, getConfigFilePath, PRODUCT_VERSION } from "@grok-edge-mcp/shared/node";
import { loadOrCreateConfig } from "./config.js";
import { startBridge } from "./runtime.js";

interface CliArgs {
  command: string;
  host?: string;
  wsPort?: number;
  mcpPort?: number;
  noTailscale: boolean;
}

function parseArgs(argv: string[]): CliArgs {
  const args: CliArgs = { command: "start", noTailscale: false };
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
  grok-edge-mcp-bridge start [--host <ip>] [--ws-port <n>] [--mcp-port <n>] [--no-tailscale]
  grok-edge-mcp-bridge token
  grok-edge-mcp-bridge doctor

The WebSocket server always binds to 127.0.0.1.
The MCP Streamable HTTP endpoint binds to a Tailscale 100.64.0.0/10 address when one is present,
otherwise 127.0.0.1. Pass --host to override, or --no-tailscale to force localhost.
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

  if (args.command === "token" || args.command === "doctor") {
    const config = await loadOrCreateConfig();
    console.log(`Config directory: ${getConfigDir()}`);
    console.log(`Config file:      ${getConfigFilePath()}`);
    console.log(`Extension token:  ${config.extensionToken}`);
    console.log(`MCP token:        ${config.mcpToken}`);
    console.log(`WebSocket:        ws://127.0.0.1:${config.wsPort}`);
    console.log(`MCP default port: ${config.mcpPort}`);
    if (args.command === "doctor") {
      const bridge = await startBridge({ preferTailscale: true, wsPort: 0, mcpPort: 0 });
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

  const startOptions: {
    host?: string;
    wsPort?: number;
    mcpPort?: number;
    preferTailscale: boolean;
  } = {
    preferTailscale: !args.noTailscale,
  };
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
  console.log(`Pair the Edge extension with the extension token from: grok-edge-mcp-bridge token`);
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
