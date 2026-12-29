import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { toNodeHandler } from "@modelcontextprotocol/node";
import * as z from "zod/v4";
import {
  extractBearerToken,
  MCP_PATH,
  PRODUCT_NAME,
  PRODUCT_VERSION,
  tokensEqual,
} from "@grok-edge-mcp/shared/node";
import type { ExtensionHub } from "./hub.js";

export interface McpHttpOptions {
  host: string;
  port: number;
  token: string;
  hub: ExtensionHub;
}

function textResult(value: unknown, isError = false) {
  return {
    content: [{ type: "text" as const, text: typeof value === "string" ? value : JSON.stringify(value, null, 2) }],
    isError,
  };
}

function imageResult(base64: string, mimeType = "image/png") {
  return {
    content: [
      { type: "image" as const, data: base64, mimeType },
      { type: "text" as const, text: "Screenshot of the attached tab." },
    ],
  };
}

async function runTool(hub: ExtensionHub, tool: string, args: Record<string, unknown>) {
  try {
    const result = await hub.invokeTool(tool, args);
    if (tool === "screenshot_tab" && result && typeof result === "object" && "data" in result) {
      const payload = result as { data: string; mimeType?: string };
      return imageResult(payload.data, payload.mimeType ?? "image/png");
    }
    return textResult(result);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return textResult(message, true);
  }
}

function createBridgeMcpServer(hub: ExtensionHub): McpServer {
  const server = new McpServer({ name: PRODUCT_NAME, version: PRODUCT_VERSION });

  server.registerTool(
    "list_attached_tabs",
    {
      description: "List only the Edge tabs the user has explicitly attached. Unattached tabs are invisible.",
      inputSchema: z.object({}),
      annotations: { readOnlyHint: true },
    },
    async () => runTool(hub, "list_attached_tabs", {}),
  );

  server.registerTool(
    "get_tab_info",
    {
      description: "Get title, URL, and guardrail state for an attached tab.",
      inputSchema: z.object({ tabId: z.number().int() }),
      annotations: { readOnlyHint: true },
    },
    async ({ tabId }) => runTool(hub, "get_tab_info", { tabId }),
  );

  server.registerTool(
    "focus_tab",
    {
      description: "Focus an attached tab in Microsoft Edge.",
      inputSchema: z.object({ tabId: z.number().int() }),
    },
    async ({ tabId }) => runTool(hub, "focus_tab", { tabId }),
  );

  server.registerTool(
    "screenshot_tab",
    {
      description: "Capture a PNG screenshot of an attached tab.",
      inputSchema: z.object({ tabId: z.number().int() }),
      annotations: { readOnlyHint: true },
    },
    async ({ tabId }) => runTool(hub, "screenshot_tab", { tabId }),
  );

  server.registerTool(
    "get_page_snapshot",
    {
      description:
        "Return a structured interactive-element tree with stable refs, selectors, and visible text for an attached tab.",
      inputSchema: z.object({ tabId: z.number().int() }),
      annotations: { readOnlyHint: true },
    },
    async ({ tabId }) => runTool(hub, "get_page_snapshot", { tabId }),
  );

  server.registerTool(
    "get_page_text",
    {
      description: "Extract visible text from an attached tab.",
      inputSchema: z.object({ tabId: z.number().int() }),
      annotations: { readOnlyHint: true },
    },
    async ({ tabId }) => runTool(hub, "get_page_text", { tabId }),
  );

  server.registerTool(
    "get_console_errors",
    {
      description: "Return console errors and uncaught exceptions collected from an attached tab.",
      inputSchema: z.object({ tabId: z.number().int() }),
      annotations: { readOnlyHint: true },
    },
    async ({ tabId }) => runTool(hub, "get_console_errors", { tabId }),
  );

  server.registerTool(
    "navigate_tab",
    {
      description: "Navigate an attached tab to a URL. Blocked in read-only mode.",
      inputSchema: z.object({ tabId: z.number().int(), url: z.string().url() }),
    },
    async ({ tabId, url }) => runTool(hub, "navigate_tab", { tabId, url }),
  );

  server.registerTool(
    "click",
    {
      description: "Click an element in an attached tab by snapshot ref or CSS selector. Blocked in read-only mode.",
      inputSchema: z.object({
        tabId: z.number().int(),
        ref: z.string().optional(),
        selector: z.string().optional(),
      }),
    },
    async ({ tabId, ref, selector }) => runTool(hub, "click", { tabId, ref, selector }),
  );

  server.registerTool(
    "type_text",
    {
      description: "Type text into an element in an attached tab. Blocked in read-only mode.",
      inputSchema: z.object({
        tabId: z.number().int(),
        text: z.string(),
        ref: z.string().optional(),
        selector: z.string().optional(),
        clear: z.boolean().optional(),
      }),
    },
    async ({ tabId, text, ref, selector, clear }) =>
      runTool(hub, "type_text", { tabId, text, ref, selector, clear }),
  );

  server.registerTool(
    "select_option",
    {
      description: "Select an option in a <select> element. Blocked in read-only mode.",
      inputSchema: z.object({
        tabId: z.number().int(),
        value: z.string(),
        ref: z.string().optional(),
        selector: z.string().optional(),
      }),
    },
    async ({ tabId, value, ref, selector }) => runTool(hub, "select_option", { tabId, value, ref, selector }),
  );

  server.registerTool(
    "press_key",
    {
      description: "Press a keyboard key in an attached tab. Blocked in read-only mode.",
      inputSchema: z.object({
        tabId: z.number().int(),
        key: z.string(),
        ref: z.string().optional(),
        selector: z.string().optional(),
      }),
    },
    async ({ tabId, key, ref, selector }) => runTool(hub, "press_key", { tabId, key, ref, selector }),
  );

  server.registerTool(
    "scroll",
    {
      description: "Scroll an attached tab or a specific element.",
      inputSchema: z.object({
        tabId: z.number().int(),
        direction: z.enum(["up", "down", "left", "right"]).optional(),
        amount: z.number().optional(),
        ref: z.string().optional(),
        selector: z.string().optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ tabId, direction, amount, ref, selector }) =>
      runTool(hub, "scroll", { tabId, direction, amount, ref, selector }),
  );

  server.registerTool(
    "wait_for",
    {
      description: "Wait until text, a selector, or a snapshot ref appears in an attached tab.",
      inputSchema: z.object({
        tabId: z.number().int(),
        text: z.string().optional(),
        selector: z.string().optional(),
        ref: z.string().optional(),
        timeoutMs: z.number().int().positive().optional(),
      }),
      annotations: { readOnlyHint: true },
    },
    async ({ tabId, text, selector, ref, timeoutMs }) =>
      runTool(hub, "wait_for", { tabId, text, selector, ref, timeoutMs }),
  );

  return server;
}

function isAllowedOrigin(origin: string | undefined, host: string): boolean {
  if (!origin) {
    return true;
  }
  try {
    const url = new URL(origin);
    if (url.hostname === "127.0.0.1" || url.hostname === "localhost" || url.hostname === host) {
      return true;
    }
    if (url.hostname.endsWith(".ts.net")) {
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isAllowedHostHeader(header: string | undefined, bindHost: string): boolean {
  if (!header) {
    return true;
  }
  const hostname = header.split(":")[0]?.replace(/^\[|\]$/g, "") ?? "";
  if (hostname === "127.0.0.1" || hostname === "localhost" || hostname === bindHost) {
    return true;
  }
  if (hostname.endsWith(".ts.net")) {
    return true;
  }
  return false;
}

export async function startMcpHttpServer(options: McpHttpOptions): Promise<{
  port: number;
  host: string;
  close: () => Promise<void>;
}> {
  const mcpHandler = createMcpHandler(() => createBridgeMcpServer(options.hub));
  const nodeHandler = toNodeHandler(mcpHandler);

  const server = createServer((req: IncomingMessage, res: ServerResponse) => {
    void handleRequest(req, res);
  });

  async function handleRequest(req: IncomingMessage, res: ServerResponse): Promise<void> {
    const url = new URL(req.url ?? "/", `http://${options.host}`);
    if (url.pathname === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      res.end(JSON.stringify({ ok: true, extensionConnected: options.hub.extensionConnected }));
      return;
    }

    if (url.pathname !== MCP_PATH) {
      res.writeHead(404, { "content-type": "application/json" });
      res.end(JSON.stringify({ error: "not found" }));
      return;
    }

    if (!isAllowedHostHeader(req.headers.host, options.host)) {
      res.writeHead(403, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Invalid Host header" }, id: null }));
      return;
    }

    const origin = typeof req.headers.origin === "string" ? req.headers.origin : undefined;
    if (!isAllowedOrigin(origin, options.host)) {
      res.writeHead(403, { "content-type": "application/json" });
      res.end(JSON.stringify({ jsonrpc: "2.0", error: { code: -32000, message: "Invalid Origin header" }, id: null }));
      return;
    }

    const presented = extractBearerToken(
      typeof req.headers.authorization === "string" ? req.headers.authorization : undefined,
    );
    if (!presented || !tokensEqual(options.token, presented)) {
      res.writeHead(401, { "content-type": "application/json", "www-authenticate": "Bearer" });
      res.end(JSON.stringify({ error: "unauthorized" }));
      return;
    }

    await nodeHandler(req as Parameters<typeof nodeHandler>[0], res);
  }

  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(options.port, options.host, () => resolve());
  });

  const address = server.address();
  const port = typeof address === "object" && address ? address.port : options.port;

  return {
    host: options.host,
    port,
    close: async () => {
      await mcpHandler.close();
      server.closeAllConnections?.();
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}
