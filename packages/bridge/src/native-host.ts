import { stdin, stdout } from "node:process";
import { generateBearerToken } from "@grok-edge-mcp/shared/node";
import { loadOrCreateConfig, saveConfig, type BindMode } from "./config.js";
import { ensureBridgeRunning, restartBridge } from "./daemon.js";
import { decodeNativeMessages, encodeNativeMessage } from "./native-messaging.js";
import { getPairingInfo, getPublicStatus, updateBridgeSettings } from "./pairing.js";
import { startUserService } from "./service.js";

interface NativeRequest {
  id?: string;
  type?: string;
  wsPort?: number;
  mcpPort?: number;
  bindMode?: BindMode;
  mcpHost?: string;
}

function reply(id: string | undefined, payload: Record<string, unknown>): void {
  stdout.write(encodeNativeMessage({ id, ok: true, ...payload }));
}

function fail(id: string | undefined, error: string): void {
  stdout.write(encodeNativeMessage({ id, ok: false, error }));
}

async function handle(request: NativeRequest): Promise<void> {
  const type = request.type ?? "status";
  try {
    if (type === "status" || type === "hello") {
      await startUserService().catch(() => false);
      await ensureBridgeRunning(undefined, 4000);
      reply(request.id, { status: await getPublicStatus() });
      return;
    }
    if (type === "ensure_running" || type === "start") {
      await startUserService().catch(() => false);
      const running = await ensureBridgeRunning();
      reply(request.id, { running, status: await getPublicStatus() });
      return;
    }
    if (type === "get_pairing") {
      await ensureBridgeRunning();
      reply(request.id, { pairing: await getPairingInfo(), status: await getPublicStatus() });
      return;
    }
    if (type === "restart") {
      const running = await restartBridge();
      reply(request.id, { running, status: await getPublicStatus() });
      return;
    }
    if (type === "update_settings") {
      const patch: {
        wsPort?: number;
        mcpPort?: number;
        bindMode?: BindMode;
        mcpHost?: string;
      } = {};
      if (typeof request.wsPort === "number") {
        patch.wsPort = request.wsPort;
      }
      if (typeof request.mcpPort === "number") {
        patch.mcpPort = request.mcpPort;
      }
      if (request.bindMode) {
        patch.bindMode = request.bindMode;
      }
      if (typeof request.mcpHost === "string") {
        patch.mcpHost = request.mcpHost;
      }
      await updateBridgeSettings(patch);
      const running = await restartBridge();
      reply(request.id, { running, pairing: await getPairingInfo(), status: await getPublicStatus() });
      return;
    }
    if (type === "rotate_tokens") {
      const config = await loadOrCreateConfig();
      config.extensionToken = generateBearerToken();
      config.mcpToken = generateBearerToken();
      await saveConfig(config);
      const running = await restartBridge();
      reply(request.id, { running, pairing: await getPairingInfo(), status: await getPublicStatus() });
      return;
    }
    fail(request.id, `Unknown native host request '${type}'.`);
  } catch (error) {
    fail(request.id, error instanceof Error ? error.message : String(error));
  }
}

export async function runNativeHost(): Promise<void> {
  let pending = Buffer.alloc(0);
  stdin.on("data", (chunk: Buffer | string) => {
    const buffer = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
    pending = Buffer.concat([pending, buffer]);
    const decoded = decodeNativeMessages(pending);
    pending = Buffer.from(decoded.rest);
    for (const message of decoded.messages) {
      void handle((message ?? {}) as NativeRequest);
    }
  });
  stdin.on("end", () => {
    process.exit(0);
  });
  stdin.resume();
}
