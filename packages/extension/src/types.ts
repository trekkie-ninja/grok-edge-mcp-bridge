import type { AttachedTab, AuditEntry, GuardrailState } from "@grok-edge-mcp/shared";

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
  showBotCursor: boolean;
  recentAudit: AuditEntry[];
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
  | { type: "set_bot_cursor"; enabled: boolean }
  | { type: "reconnect" };
