import { mkdtemp, readFile, rm } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { Client, StreamableHTTPClientTransport } from "@modelcontextprotocol/client";
import type { AttachedTab, BridgeToExtensionMessage, ExtensionToBridgeMessage } from "@grok-edge-mcp/shared";
import { startBridge, type RunningBridge } from "./runtime.js";

const attachedTab: AttachedTab = {
  tabId: 11,
  windowId: 1,
  title: "Inbox",
  url: "https://mail.example/inbox",
  origin: "https://mail.example",
  readOnly: true,
  noSubmit: true,
  attachedAt: new Date().toISOString(),
};

class FakeExtension {
  socket: WebSocket | undefined;
  tabs: AttachedTab[] = [attachedTab];
  globalGuards = { readOnly: true, noSubmit: true };
  calls: Array<{ tool: string; args: Record<string, unknown> }> = [];

  async connect(port: number, token: string): Promise<void> {
    await new Promise<void>((resolve, reject) => {
      const socket = new WebSocket(`ws://127.0.0.1:${port}/?token=${encodeURIComponent(token)}`);
      this.socket = socket;
      socket.once("open", () => resolve());
      socket.once("error", reject);
      socket.on("message", (data) => {
        const message = JSON.parse(String(data)) as BridgeToExtensionMessage;
        if (message.type === "request_tabs" || message.type === "hello_ok") {
          this.publish();
        }
        if (message.type === "tool_call") {
          this.calls.push({ tool: message.tool, args: message.args });
          this.reply(message.id, message.tool, message.args);
        }
      });
    });
  }

  publish(): void {
    this.send({ type: "tabs_updated", tabs: this.tabs, globalGuards: this.globalGuards });
  }

  reply(id: string, tool: string, args: Record<string, unknown>): void {
    if (tool === "list_attached_tabs") {
      this.send({ type: "tool_result", id, ok: true, result: { tabs: this.tabs } });
      return;
    }
    const tabId = Number(args.tabId);
    if (!this.tabs.some((tab) => tab.tabId === tabId)) {
      this.send({ type: "tool_result", id, ok: false, error: `Tab ${tabId} is not attached.` });
      return;
    }
    if (tool === "get_tab_info") {
      this.send({ type: "tool_result", id, ok: true, result: this.tabs.find((tab) => tab.tabId === tabId) });
      return;
    }
    if (tool === "describe_click_target") {
      const selector = String(args.selector ?? "");
      const submit = selector.includes("submit") || selector.includes("pay");
      this.send({
        type: "tool_result",
        id,
        ok: true,
        result: {
          tagName: "button",
          type: submit ? "submit" : "button",
          insideForm: submit,
          role: "button",
          text: submit ? "Pay" : "Save draft",
        },
      });
      return;
    }
    if (tool === "screenshot_tab") {
      this.send({
        type: "tool_result",
        id,
        ok: true,
        result: { data: "iVBORw0KGgo=", mimeType: "image/png" },
      });
      return;
    }
    this.send({ type: "tool_result", id, ok: true, result: { ok: true, tool } });
  }

  send(message: ExtensionToBridgeMessage): void {
    this.socket?.send(JSON.stringify(message));
  }

  close(): void {
    this.socket?.close();
  }
}

async function waitFor(predicate: () => boolean, timeoutMs = 3000): Promise<void> {
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (predicate()) {
      return;
    }
    await new Promise((resolve) => setTimeout(resolve, 25));
  }
  throw new Error("timed out");
}

describe("local bridge", () => {
  let tempDir: string | undefined;
  let bridge: RunningBridge | undefined;
  let extension: FakeExtension | undefined;
  let mcpPort = 0;

  afterEach(async () => {
    extension?.close();
    await bridge?.close();
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
    tempDir = undefined;
    bridge = undefined;
    extension = undefined;
    mcpPort = 0;
  });

  async function boot(): Promise<RunningBridge> {
    tempDir = await mkdtemp(path.join(os.tmpdir(), "grok-edge-mcp-"));
    mcpPort = 18000 + Math.floor(Math.random() * 2000);
    bridge = await startBridge({
      configDir: tempDir,
      host: "127.0.0.1",
      wsPort: 0,
      mcpPort,
      preferTailscale: false,
    });
    return bridge;
  }

  function localhostMcpUrl(): string {
    if (!Number.isInteger(mcpPort) || mcpPort < 1 || mcpPort > 65535) {
      throw new Error(`Unexpected MCP port ${mcpPort}`);
    }
    return `http://127.0.0.1:${mcpPort}/mcp`;
  }

  it("binds the extension WebSocket to localhost only and persists tokens", async () => {
    const running = await boot();
    expect(running.wsHost).toBe("127.0.0.1");
    expect(running.hub.listeningAddress()?.address).toBe("127.0.0.1");
    const config = JSON.parse(await readFile(path.join(tempDir!, "config.json"), "utf8")) as {
      extensionToken: string;
      mcpToken: string;
    };
    expect(config.extensionToken.length).toBeGreaterThan(20);
    expect(config.mcpToken.length).toBeGreaterThan(20);
    expect(config.extensionToken).not.toBe(config.mcpToken);
  });

  it("rejects WebSocket clients with a missing or wrong bearer token", async () => {
    const running = await boot();
    const unauthorized = await new Promise<number>((resolve) => {
      const socket = new WebSocket(`ws://127.0.0.1:${running.wsPort}/`);
      socket.on("close", (code) => resolve(code));
    });
    expect(unauthorized).toBe(4401);

    const wrong = await new Promise<number>((resolve) => {
      const socket = new WebSocket(`ws://127.0.0.1:${running.wsPort}/?token=wrong-token`);
      socket.on("close", (code) => resolve(code));
    });
    expect(wrong).toBe(4401);
  });

  it("accepts a WebSocket client that presents the per-install token", async () => {
    const running = await boot();
    extension = new FakeExtension();
    await extension.connect(running.wsPort, running.config.extensionToken);
    await waitFor(() => running.hub.extensionConnected);
    expect(running.hub.extensionConnected).toBe(true);
  });

  it("rejects MCP requests without the MCP bearer token", async () => {
    await boot();
    const response = await fetch(localhostMcpUrl(), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/list" }),
    });
    expect(response.status).toBe(401);
  });

  it("completes an MCP handshake, lists tools, and executes list_attached_tabs", async () => {
    const running = await boot();
    extension = new FakeExtension();
    await extension.connect(running.wsPort, running.config.extensionToken);
    await waitFor(() => running.hub.tabs.length === 1);

    const client = new Client({ name: "test-client", version: "0.1.0" });
    const transport = new StreamableHTTPClientTransport(new URL(localhostMcpUrl()), {
      requestInit: {
        headers: {
          Authorization: `Bearer ${running.config.mcpToken}`,
        },
      },
    });
    await client.connect(transport);
    const tools = await client.listTools();
    const names = tools.tools.map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining([
        "list_attached_tabs",
        "get_tab_info",
        "screenshot_tab",
        "click",
        "type_text",
        "navigate_tab",
      ]),
    );

    const listed = await client.callTool({ name: "list_attached_tabs", arguments: {} });
    expect(listed.isError).toBeFalsy();
    const text = listed.content.find((block) => block.type === "text");
    expect(text && text.type === "text" ? text.text : "").toContain("Inbox");
    await client.close();
  });

  it("hides unattached tabs from list, read, screenshot, and drive tools", async () => {
    const running = await boot();
    extension = new FakeExtension();
    await extension.connect(running.wsPort, running.config.extensionToken);
    await waitFor(() => running.hub.tabs.length === 1);

    await expect(running.hub.invokeTool("get_tab_info", { tabId: 99 })).rejects.toThrow(/not attached/);
    await expect(running.hub.invokeTool("screenshot_tab", { tabId: 99 })).rejects.toThrow(/not attached/);
    await expect(running.hub.invokeTool("get_page_text", { tabId: 99 })).rejects.toThrow(/not attached/);
    await expect(running.hub.invokeTool("click", { tabId: 99, selector: "button" })).rejects.toThrow(/not attached/);
    const listed = (await running.hub.invokeTool("list_attached_tabs", {})) as { tabs: AttachedTab[] };
    expect(listed.tabs.map((tab) => tab.tabId)).toEqual([11]);
    expect(extension.calls.some((call) => call.args.tabId === 99)).toBe(false);
  });

  it("enforces read-only mode on the bridge before the extension is asked to mutate", async () => {
    const running = await boot();
    extension = new FakeExtension();
    await extension.connect(running.wsPort, running.config.extensionToken);
    await waitFor(() => running.hub.tabs.length === 1);

    await expect(running.hub.invokeTool("click", { tabId: 11, selector: "a" })).rejects.toThrow(/Read-only/);
    await expect(running.hub.invokeTool("type_text", { tabId: 11, text: "hi" })).rejects.toThrow(/Read-only/);
    await expect(running.hub.invokeTool("navigate_tab", { tabId: 11, url: "https://example.com" })).rejects.toThrow(
      /Read-only/,
    );
    expect(extension.calls.filter((call) => call.tool === "click")).toHaveLength(0);

    const info = await running.hub.invokeTool("get_tab_info", { tabId: 11 });
    expect(info).toMatchObject({ tabId: 11, title: "Inbox" });
  });

  it("enforces the no-submit guard for submit-control clicks", async () => {
    const running = await boot();
    extension = new FakeExtension();
    extension.tabs = [{ ...attachedTab, readOnly: false, noSubmit: true }];
    extension.globalGuards = { readOnly: false, noSubmit: true };
    await extension.connect(running.wsPort, running.config.extensionToken);
    await waitFor(() => running.hub.tabs[0]?.readOnly === false);

    await expect(running.hub.invokeTool("click", { tabId: 11, selector: "#pay-submit" })).rejects.toThrow(/No-submit/);
    const allowed = await running.hub.invokeTool("click", { tabId: 11, selector: "#save-draft" });
    expect(allowed).toMatchObject({ ok: true, tool: "click" });
  });

  it("forwards mutating tools after read-only is lifted and records audit entries", async () => {
    const running = await boot();
    extension = new FakeExtension();
    extension.tabs = [{ ...attachedTab, readOnly: false, noSubmit: true }];
    extension.globalGuards = { readOnly: false, noSubmit: true };
    await extension.connect(running.wsPort, running.config.extensionToken);
    await waitFor(() => running.hub.tabs[0]?.readOnly === false);

    const result = await running.hub.invokeTool("click", { tabId: 11, selector: "#save-draft" });
    expect(result).toMatchObject({ ok: true, tool: "click" });
    const recent = running.audit.recent(5);
    expect(recent.some((entry) => entry.tool === "click" && entry.allowed)).toBe(true);
  });
});
