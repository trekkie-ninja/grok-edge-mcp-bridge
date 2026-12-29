import type { AttachedTab, AuditEntry, GuardrailState } from "@grok-edge-mcp/shared";

export type BridgeInstallState = "connected" | "not_running" | "needs_install" | "needs_pairing" | "connecting";

export type BindMode = "auto" | "localhost" | "explicit";
export type McpHostSource = "explicit" | "tailscale" | "localhost" | "unknown";

export interface TabOverride {
  readOnly?: boolean;
  noSubmit?: boolean;
}

export interface ExtensionState {
  token: string;
  wsUrl: string;
  connected: boolean;
  lastError: string;
  attachedTabIds: number[];
  globalGuards: GuardrailState;
  tabOverrides: Record<string, TabOverride>;
  showPageIndicator: boolean;
  showAttachBorder: boolean;
  showBotCursor: boolean;
  botCursorSize: "small" | "medium" | "large";
  botCursorStyle: "classic-dark" | "classic-light" | "minimal-dot" | "starship" | "falcon-booster" | "cybertruck" | "gork";
  botCursorIdleMs: number;
  recentAudit: AuditEntry[];
  installState: BridgeInstallState;
  nativeHostInstalled: boolean;
  mcpUrl: string;
  mcpToken: string;
  bindMode: BindMode;
  wsPort: number;
  mcpPort: number;
  mcpHost: string;
  mcpHostSource: McpHostSource;
}

export interface UiTab {
  tabId: number;
  windowId: number;
  title: string;
  url: string;
  attached: boolean;
  readOnly: boolean;
  noSubmit: boolean;
}

export interface UiSnapshot {
  state: ExtensionState;
  tabs: UiTab[];
  attached: AttachedTab[];
}

export type UiRequest =
  | { type: "get_snapshot" }
  | { type: "save_pairing"; token: string; wsUrl: string }
  | { type: "attach"; tabId: number }
  | { type: "detach"; tabId: number }
  | { type: "detach_all" }
  | { type: "set_global_guards"; readOnly: boolean; noSubmit: boolean }
  | { type: "set_tab_override"; tabId: number; readOnly?: boolean; noSubmit?: boolean }
  | { type: "set_page_indicator"; enabled: boolean }
  | { type: "set_attach_border"; enabled: boolean }
  | { type: "set_bot_cursor"; enabled: boolean }
  | { type: "set_bot_cursor_size"; size: "small" | "medium" | "large" }
  | {
      type: "set_bot_cursor_style";
      style: "classic-dark" | "classic-light" | "minimal-dot" | "starship" | "falcon-booster" | "cybertruck" | "gork";
    }
  | { type: "set_bot_cursor_idle_ms"; idleMs: number }
  | { type: "reconnect" }
  | { type: "start_bridge" }
  | { type: "open_options" }
  | { type: "save_settings"; wsPort: number; mcpPort: number; bindMode: BindMode; mcpHost: string }
  | { type: "rotate_tokens" }
  | { type: "copy_mcp_token" };
