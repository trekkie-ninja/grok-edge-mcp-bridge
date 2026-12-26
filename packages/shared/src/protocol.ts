import type { GuardrailState } from "./guardrails.js";

export interface AttachedTab {
  tabId: number;
  windowId: number;
  title: string;
  url: string;
  origin: string;
  readOnly: boolean;
  noSubmit: boolean;
  attachedAt: string;
}

export interface AuditEntry {
  timestamp: string;
  tool: string;
  tabId?: number;
  origin?: string;
  allowed: boolean;
  reason: string;
  durationMs?: number;
}

export interface BridgeStatus {
  extensionConnected: boolean;
  attachedTabs: AttachedTab[];
  globalGuards: GuardrailState;
  recentAudit: AuditEntry[];
}

export type ExtensionToBridgeMessage =
  | { type: "hello"; token: string; extensionVersion: string }
  | { type: "tabs_updated"; tabs: AttachedTab[]; globalGuards: GuardrailState }
  | { type: "tool_result"; id: string; ok: true; result: unknown }
  | { type: "tool_result"; id: string; ok: false; error: string }
  | { type: "pong" };

export type BridgeToExtensionMessage =
  | { type: "hello_ok"; serverVersion: string }
  | { type: "hello_error"; reason: string }
  | { type: "tool_call"; id: string; tool: string; args: Record<string, unknown> }
  | { type: "ping" }
  | { type: "request_tabs" }
  | { type: "audit"; entries: AuditEntry[] };

export function originFromUrl(url: string): string {
  try {
    return new URL(url).origin;
  } catch {
    return "";
  }
}
