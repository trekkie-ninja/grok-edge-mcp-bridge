export const PRODUCT_NAME = "grok-edge-mcp-bridge";
export const PRODUCT_DISPLAY_NAME = "Grok Edge MCP Bridge";
export const PRODUCT_VERSION = "0.2.0"; // x-release-please-version

export const WS_DEFAULT_HOST = "127.0.0.1";
export const WS_DEFAULT_PORT = 17373;
export const MCP_DEFAULT_PORT = 17374;
export const MCP_PATH = "/mcp";

export const NATIVE_HOST_NAME = "ninja.trekkie.grok_edge_mcp";
export const EXTENSION_ID = "odhocdnphhjhngkogcpdaengbfhgcemk";
export const SERVICE_NAME = "grok-edge-mcp-bridge";
export const LAUNCHD_LABEL = "ninja.trekkie.grok-edge-mcp-bridge";
export const WINDOWS_TASK_NAME = "GrokEdgeMcpBridge";

export const TAILSCALE_CGNAT_START = ipv4ToInt("100.64.0.0");
export const TAILSCALE_CGNAT_END = ipv4ToInt("100.127.255.255");

export const READ_TOOLS = [
  "list_attached_tabs",
  "get_tab_info",
  "focus_tab",
  "screenshot_tab",
  "get_page_snapshot",
  "get_page_text",
  "get_console_errors",
  "scroll",
  "wait_for",
] as const;

export const MUTATING_TOOLS = [
  "navigate_tab",
  "click",
  "type_text",
  "select_option",
  "press_key",
] as const;

export const ALL_TOOLS = [...READ_TOOLS, ...MUTATING_TOOLS] as const;

export type ReadToolName = (typeof READ_TOOLS)[number];
export type MutatingToolName = (typeof MUTATING_TOOLS)[number];
export type ToolName = (typeof ALL_TOOLS)[number];

export function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map((part) => Number(part));
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) {
    return -1;
  }
  return ((parts[0]! << 24) >>> 0) + (parts[1]! << 16) + (parts[2]! << 8) + parts[3]!;
}
