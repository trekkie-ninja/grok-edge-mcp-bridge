import { randomUUID } from "node:crypto";
import type { IncomingMessage } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import {
  evaluateClickGuardrails,
  evaluateToolGuardrails,
  isToolName,
  tokensEqual,
  toolRequiresTab,
  PRODUCT_VERSION,
  WS_DEFAULT_HOST,
  type AttachedTab,
  type AuditEntry,
  type BridgeToExtensionMessage,
  type ExtensionToBridgeMessage,
  type GuardrailState,
} from "@grok-edge-mcp/shared/node";
import type { AuditLog } from "./audit-log.js";

interface PendingCall {
  resolve: (value: unknown) => void;
  reject: (error: Error) => void;
  timer: NodeJS.Timeout;
}

export interface HubOptions {
  extensionToken: string;
  host?: string;
  port: number;
  audit: AuditLog;
  callTimeoutMs?: number;
}

export class ExtensionHub {
  private server: WebSocketServer | undefined;
  private socket: WebSocket | undefined;
  private attachedTabs: AttachedTab[] = [];
  private globalGuards: GuardrailState = { readOnly: true, noSubmit: true };
  private readonly pending = new Map<string, PendingCall>();
  private pingTimer: NodeJS.Timeout | undefined;

  constructor(private readonly options: HubOptions) {}

  get extensionConnected(): boolean {
    return this.socket !== undefined && this.socket.readyState === WebSocket.OPEN;
  }

  get tabs(): AttachedTab[] {
    return this.attachedTabs;
  }

  get guards(): GuardrailState {
    return this.globalGuards;
  }

  listeningAddress(): { address: string; port: number } | undefined {
    const address = this.server?.address();
    if (!address || typeof address === "string") {
      return undefined;
    }
    return { address: address.address, port: address.port };
  }

  async start(): Promise<void> {
    const host = this.options.host ?? WS_DEFAULT_HOST;
    if (host !== "127.0.0.1" && host !== "::1") {
      throw new Error(`WebSocket bridge must bind to localhost, received ${host}.`);
    }

    this.server = new WebSocketServer({ host, port: this.options.port });
    this.server.on("connection", (socket, request) => {
      this.handleConnection(socket, request);
    });

    await new Promise<void>((resolve, reject) => {
      this.server?.once("listening", () => resolve());
      this.server?.once("error", reject);
    });
  }

  async stop(): Promise<void> {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
    }
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timer);
      pending.reject(new Error("Bridge shutting down."));
    }
    this.pending.clear();
    this.socket?.close();
    await new Promise<void>((resolve) => {
      if (!this.server) {
        resolve();
        return;
      }
      this.server.close(() => resolve());
    });
  }

  findTab(tabId: number): AttachedTab | undefined {
    return this.attachedTabs.find((tab) => tab.tabId === tabId);
  }

  async invokeTool(tool: string, args: Record<string, unknown>): Promise<unknown> {
    const started = Date.now();
    const tabId = typeof args.tabId === "number" ? args.tabId : undefined;
    const tab = tabId !== undefined ? this.findTab(tabId) : undefined;

    const finish = async (allowed: boolean, reason: string, result?: unknown, error?: Error) => {
      const entry: AuditEntry = {
        timestamp: new Date().toISOString(),
        tool,
        allowed,
        reason,
        durationMs: Date.now() - started,
      };
      if (tabId !== undefined) {
        entry.tabId = tabId;
      }
      if (tab?.origin) {
        entry.origin = tab.origin;
      }
      await this.options.audit.record(entry);
      this.send({ type: "audit", entries: this.options.audit.recent(20) });
      if (error) {
        throw error;
      }
      return result;
    };

    if (!isToolName(tool)) {
      return finish(false, `Unknown tool '${tool}'.`, undefined, new Error(`Unknown tool '${tool}'.`));
    }

    if (!this.extensionConnected) {
      return finish(
        false,
        "Edge extension is not connected.",
        undefined,
        new Error("Edge extension is not connected to the local bridge."),
      );
    }

    if (toolRequiresTab(tool)) {
      if (tabId === undefined) {
        return finish(false, "tabId is required.", undefined, new Error("tabId is required."));
      }
      if (!tab) {
        return finish(
          false,
          `Tab ${tabId} is not attached.`,
          undefined,
          new Error(`Tab ${tabId} is not attached. Attach it in the Edge extension first.`),
        );
      }
    }

    const effectiveGuards: GuardrailState = tab
      ? { readOnly: tab.readOnly, noSubmit: tab.noSubmit }
      : this.globalGuards;
    const decision = evaluateToolGuardrails(tool, effectiveGuards);
    if (!decision.allowed) {
      return finish(false, decision.reason, undefined, new Error(decision.reason));
    }

    if (tool === "click" && effectiveGuards.noSubmit) {
      try {
        const target = (await this.callExtension("describe_click_target", args)) as {
          tagName?: string;
          type?: string;
          insideForm?: boolean;
          role?: string;
          text?: string;
        };
        if (!target || typeof target !== "object") {
          const selector = typeof args.selector === "string" ? args.selector : "";
          const message = selector
            ? `No element matched selector ${selector}`
            : "No element matched the given ref or selector.";
          return finish(false, message, undefined, new Error(message));
        }
        const clickDecision = evaluateClickGuardrails(effectiveGuards, target);
        if (!clickDecision.allowed) {
          return finish(false, clickDecision.reason, undefined, new Error(clickDecision.reason));
        }
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        return finish(false, message, undefined, error instanceof Error ? error : new Error(message));
      }
    }

    try {
      const result = await this.callExtension(tool, args);
      return finish(true, "allowed", result);
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return finish(false, message, undefined, error instanceof Error ? error : new Error(message));
    }
  }

  private handleConnection(socket: WebSocket, request: IncomingMessage): void {
    const url = new URL(request.url ?? "/", "http://127.0.0.1");
    const queryToken = url.searchParams.get("token") ?? undefined;
    const header = request.headers.authorization;
    const headerToken = header?.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : undefined;
    const presented = queryToken ?? headerToken;

    if (!presented || !tokensEqual(this.options.extensionToken, presented)) {
      socket.close(4401, "unauthorized");
      return;
    }

    if (this.socket && this.socket.readyState === this.socket.OPEN) {
      this.socket.close(4000, "replaced");
    }

    this.socket = socket;
    this.send({ type: "hello_ok", serverVersion: PRODUCT_VERSION });
    this.send({ type: "request_tabs" });

    socket.on("message", (data) => {
      this.onMessage(String(data));
    });
    socket.on("close", () => {
      if (this.socket === socket) {
        this.socket = undefined;
        this.attachedTabs = [];
      }
    });

    if (this.pingTimer) {
      clearInterval(this.pingTimer);
    }
    this.pingTimer = setInterval(() => {
      this.send({ type: "ping" });
    }, 20_000);
  }

  private onMessage(raw: string): void {
    let message: ExtensionToBridgeMessage;
    try {
      message = JSON.parse(raw) as ExtensionToBridgeMessage;
    } catch {
      return;
    }

    if (message.type === "hello") {
      if (!tokensEqual(this.options.extensionToken, message.token)) {
        this.send({ type: "hello_error", reason: "invalid token" });
        this.socket?.close(4401, "unauthorized");
      }
      return;
    }

    if (message.type === "tabs_updated") {
      this.attachedTabs = message.tabs;
      this.globalGuards = message.globalGuards;
      return;
    }

    if (message.type === "tool_result") {
      const pending = this.pending.get(message.id);
      if (!pending) {
        return;
      }
      clearTimeout(pending.timer);
      this.pending.delete(message.id);
      if (message.ok) {
        pending.resolve(message.result);
      } else {
        pending.reject(new Error(message.error));
      }
    }
  }

  private callExtension(tool: string, args: Record<string, unknown>): Promise<unknown> {
    const id = randomUUID();
    const timeoutMs = this.options.callTimeoutMs ?? 20_000;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Extension timed out while running ${tool}.`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.send({ type: "tool_call", id, tool, args });
    });
  }

  private send(message: BridgeToExtensionMessage): void {
    if (this.socket && this.socket.readyState === this.socket.OPEN) {
      this.socket.send(JSON.stringify(message));
    }
  }
}
