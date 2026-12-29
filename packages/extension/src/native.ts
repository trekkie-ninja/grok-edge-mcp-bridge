import { NATIVE_HOST_NAME } from "@grok-edge-mcp/shared";
import type { BindMode, McpHostSource } from "./types.js";

export interface NativePairing {
  extensionToken: string;
  mcpToken: string;
  wsUrl: string;
  mcpUrl: string;
  mcpHost: string;
  mcpPort: number;
  wsPort: number;
  bindMode: BindMode;
  mcpHostSource?: McpHostSource;
}

export interface NativeStatus {
  installed: true;
  running: boolean;
  version: string;
  wsUrl: string;
  mcpUrl: string;
  mcpHost: string;
  mcpPort: number;
  wsPort: number;
  bindMode: BindMode;
  mcpHostSource?: McpHostSource;
}

export interface NativeResponse {
  ok: boolean;
  error?: string;
  status?: NativeStatus;
  pairing?: NativePairing;
  running?: boolean;
}

const NATIVE_TIMEOUT_MS = 12_000;

export function nativeMessagingAvailable(): boolean {
  return typeof chrome !== "undefined" && typeof chrome.runtime?.sendNativeMessage === "function";
}

export async function sendNative(message: Record<string, unknown>): Promise<NativeResponse> {
  if (!nativeMessagingAvailable()) {
    return { ok: false, error: "needs_install" };
  }

  return new Promise((resolve) => {
    const timer = setTimeout(() => {
      resolve({ ok: false, error: "The local bridge helper did not respond." });
    }, NATIVE_TIMEOUT_MS);

    try {
      chrome.runtime.sendNativeMessage(NATIVE_HOST_NAME, message, (response: NativeResponse | undefined) => {
        clearTimeout(timer);
        const lastError = chrome.runtime.lastError?.message ?? "";
        if (lastError) {
          const missing =
            /not found|not registered|forbidden|access to the specified native messaging host/i.test(lastError);
          resolve({ ok: false, error: missing ? "needs_install" : lastError });
          return;
        }
        if (!response) {
          resolve({ ok: false, error: "needs_install" });
          return;
        }
        resolve(response);
      });
    } catch (error) {
      clearTimeout(timer);
      resolve({ ok: false, error: error instanceof Error ? error.message : String(error) });
    }
  });
}
