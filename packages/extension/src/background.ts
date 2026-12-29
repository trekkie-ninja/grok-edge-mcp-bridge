import {
  evaluateClickGuardrails,
  evaluateKeyGuardrails,
  evaluateToolGuardrails,
  MCP_DEFAULT_PORT,
  originFromUrl,
  PRODUCT_VERSION,
  resolveGuardrails,
  WS_DEFAULT_PORT,
  type AttachedTab,
  type BridgeToExtensionMessage,
  type ExtensionToBridgeMessage,
  type GuardrailState,
} from "@grok-edge-mcp/shared";
import { sendNative } from "./native.js";
import { nextBackoffMs } from "./reconnect.js";
import { executeTabScript, optionalScriptString } from "./script-args.js";
import { isScriptableUrl } from "./scriptable-url.js";
import type { BridgeInstallState, ExtensionState, TabOverride, UiRequest, UiSnapshot, UiTab } from "./types.js";

const DEFAULT_WS_URL = `ws://127.0.0.1:${WS_DEFAULT_PORT}`;
const STORAGE_KEY = "grokEdgeMcpState";

const defaultState = (): ExtensionState => ({
  token: "",
  wsUrl: DEFAULT_WS_URL,
  connected: false,
  lastError: "",
  attachedTabIds: [],
  globalGuards: { readOnly: true, noSubmit: true },
  tabOverrides: {},
  showPageIndicator: true,
  showAttachBorder: true,
  showBotCursor: true,
  botCursorSize: "large",
  botCursorStyle: "classic-dark",
  botCursorIdleMs: 18000,
  recentAudit: [],
  installState: "connecting",
  nativeHostInstalled: false,
  mcpUrl: "",
  mcpToken: "",
  bindMode: "localhost",
  wsPort: WS_DEFAULT_PORT,
  mcpPort: MCP_DEFAULT_PORT,
  mcpHost: "",
  mcpHostSource: "unknown",
});

let state: ExtensionState = defaultState();
let socket: WebSocket | undefined;
let reconnectAttempt = 0;
let reconnectTimer: ReturnType<typeof setTimeout> | undefined;
let connecting = false;

async function loadState(): Promise<void> {
  const stored = await chrome.storage.local.get(STORAGE_KEY);
  const value = stored[STORAGE_KEY] as ExtensionState | undefined;
  state = { ...defaultState(), ...value, connected: false };
}

async function saveState(): Promise<void> {
  const persist: ExtensionState = { ...state, connected: state.connected };
  await chrome.storage.local.set({ [STORAGE_KEY]: persist });
}

function guardsForTab(tabId: number): GuardrailState {
  return resolveGuardrails(state.globalGuards, state.tabOverrides[String(tabId)]);
}

async function currentAttachedTabs(): Promise<AttachedTab[]> {
  const tabs: AttachedTab[] = [];
  for (const tabId of state.attachedTabIds) {
    try {
      const tab = await chrome.tabs.get(tabId);
      if (tab.id === undefined) {
        continue;
      }
      const guards = guardsForTab(tab.id);
      tabs.push({
        tabId: tab.id,
        windowId: tab.windowId,
        title: tab.title ?? "",
        url: tab.url ?? "",
        origin: originFromUrl(tab.url ?? ""),
        readOnly: guards.readOnly,
        noSubmit: guards.noSubmit,
        attachedAt: new Date().toISOString(),
      });
    } catch {
      // Tab closed.
    }
  }
  state.attachedTabIds = tabs.map((tab) => tab.tabId);
  return tabs;
}

function send(message: ExtensionToBridgeMessage): void {
  if (socket && socket.readyState === WebSocket.OPEN) {
    socket.send(JSON.stringify(message));
  }
}

async function publishTabs(): Promise<void> {
  const tabs = await currentAttachedTabs();
  send({ type: "tabs_updated", tabs, globalGuards: state.globalGuards });
  await refreshBadges();
  await saveState();
}

async function refreshBadges(): Promise<void> {
  const all = await chrome.tabs.query({});
  for (const tab of all) {
    if (tab.id === undefined) {
      continue;
    }
    const attached = state.attachedTabIds.includes(tab.id);
    await chrome.action.setBadgeText({ tabId: tab.id, text: attached ? "ON" : "" });
    await chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: attached ? "#0f766e" : "#64748b" });
  }
}

async function tabScriptUrl(tabId: number): Promise<string | undefined> {
  try {
    const tab = await chrome.tabs.get(tabId);
    return tab.url;
  } catch {
    return undefined;
  }
}

async function canScriptTab(tabId: number): Promise<boolean> {
  return isScriptableUrl(await tabScriptUrl(tabId));
}

async function executeScriptSafe(
  injection: chrome.scripting.ScriptInjection<unknown[], unknown>,
): Promise<boolean> {
  const tabId = injection.target.tabId;
  if (tabId === undefined || !(await canScriptTab(tabId))) {
    return false;
  }
  try {
    await chrome.scripting.executeScript(injection);
    return true;
  } catch {
    // Restricted, discarded, or closed tabs must never crash the service worker.
    return false;
  }
}

async function injectHelpers(tabId: number): Promise<void> {
  if (!(await canScriptTab(tabId))) {
    throw new Error("Edge doesn't allow extensions to control this page.");
  }
  const injected = await executeScriptSafe({
    target: { tabId },
    files: ["content.js"],
  });
  if (!injected) {
    throw new Error("Edge doesn't allow extensions to control this page.");
  }
  if (state.showPageIndicator) {
    await executeScriptSafe({
      target: { tabId },
      func: () => {
        const existing = document.getElementById("grok-edge-mcp-indicator");
        if (existing) {
          return;
        }
        const banner = document.createElement("div");
        banner.id = "grok-edge-mcp-indicator";
        banner.textContent = "Grok Edge MCP attached";
        banner.setAttribute(
          "style",
          "position:fixed;z-index:2147483647;right:12px;bottom:12px;background:#0f766e;color:#fff;font:12px/1.4 sans-serif;padding:6px 10px;border-radius:999px;box-shadow:0 2px 8px rgba(0,0,0,.25);pointer-events:none;",
        );
        document.documentElement.appendChild(banner);
      },
    });
  }
  if (state.showAttachBorder) {
    await executeScriptSafe({
      target: { tabId },
      func: () => {
        const api = (globalThis as unknown as { grokEdgeMcp?: { showAttachFrame?: () => void } }).grokEdgeMcp;
        api?.showAttachFrame?.();
      },
    });
  }
}

async function removeIndicator(tabId: number): Promise<void> {
  await executeScriptSafe({
    target: { tabId },
    func: () => {
      document.getElementById("grok-edge-mcp-indicator")?.remove();
      const api = (globalThis as unknown as {
        grokEdgeMcp?: { removeBotCursor?: () => void; removeAttachFrame?: () => void };
      }).grokEdgeMcp;
      api?.removeBotCursor?.();
      api?.removeAttachFrame?.();
      document.getElementById("grok-edge-mcp-cursor-root")?.remove();
      document.getElementById("grok-edge-mcp-attach-frame")?.remove();
    },
  });
}

function actionLabelForTool(tool: string): string {
  switch (tool) {
    case "get_page_snapshot":
      return "Snapshot";
    case "click":
      return "Clicking";
    case "type_text":
      return "Typing";
    case "select_option":
      return "Selecting";
    case "scroll":
      return "Scrolling";
    case "press_key":
      return "Pressing key";
    case "wait_for":
      return "Waiting";
    case "navigate_tab":
      return "Navigating";
    default:
      return "Reading";
  }
}

const pendingNavigateCursor = new Set<number>();

function motionForTool(tool: string): string {
  switch (tool) {
    case "click":
      return "click";
    case "type_text":
      return "type";
    case "scroll":
      return "scroll";
    case "get_page_text":
    case "get_page_snapshot":
    case "screenshot_tab":
    case "get_console_errors":
    case "get_tab_info":
      return "scan";
    default:
      return "glide";
  }
}

async function showTabCursor(
  tabId: number,
  tool: string,
  target?: { ref?: string | null; selector?: string | null; click?: boolean },
): Promise<void> {
  if (!state.showBotCursor) {
    return;
  }
  try {
    await executeInTab(
      tabId,
      (
        label: string,
        ref: string | null,
        selector: string | null,
        click: boolean,
        size: string,
        style: string,
        motion: string,
        idleMs: number,
      ) => {
        const api = (globalThis as unknown as {
          grokEdgeMcp?: {
            showBotCursor?: (options: {
              label: string;
              ref?: string | null;
              selector?: string | null;
              click?: boolean | null;
              size?: string | null;
              style?: string | null;
              motion?: string | null;
              idleMs?: number | null;
            }) => Promise<unknown>;
          };
        }).grokEdgeMcp;
        return api?.showBotCursor?.({ label, ref, selector, click, size, style, motion, idleMs }) ?? Promise.resolve();
      },
      [
        actionLabelForTool(tool),
        optionalScriptString(target?.ref),
        optionalScriptString(target?.selector),
        Boolean(target?.click),
        state.botCursorSize,
        state.botCursorStyle,
        motionForTool(tool),
        state.botCursorIdleMs,
      ],
    );
  } catch {
    // Overlay is best-effort and must never block the underlying tool.
  }
}

async function removeCursorsFromAttachedTabs(): Promise<void> {
  for (const tabId of state.attachedTabIds) {
    try {
      await removeIndicator(tabId);
      if ((state.showPageIndicator || state.showAttachBorder) && (await canScriptTab(tabId))) {
        await injectHelpers(tabId);
      }
    } catch {
      // Restricted, discarded, or closed tabs must not block cursor cleanup.
    }
  }
}

async function attachTab(tabId: number): Promise<void> {
  if (!(await canScriptTab(tabId))) {
    throw new Error("Edge doesn't allow extensions to control this page.");
  }
  if (!state.attachedTabIds.includes(tabId)) {
    state.attachedTabIds.push(tabId);
  }
  try {
    await injectHelpers(tabId);
  } catch (error) {
    state.attachedTabIds = state.attachedTabIds.filter((id) => id !== tabId);
    throw error instanceof Error ? error : new Error(String(error));
  }
  await publishTabs();
}

async function detachTab(tabId: number): Promise<void> {
  state.attachedTabIds = state.attachedTabIds.filter((id) => id !== tabId);
  delete state.tabOverrides[String(tabId)];
  try {
    await removeIndicator(tabId);
  } catch {
    // Restricted pages cannot be scripted.
  }
  await publishTabs();
}

async function detachAll(): Promise<void> {
  const ids = [...state.attachedTabIds];
  state.attachedTabIds = [];
  state.tabOverrides = {};
  for (const tabId of ids) {
    try {
      await removeIndicator(tabId);
    } catch {
      // Restricted pages cannot be scripted.
    }
  }
  await publishTabs();
}

function assertAttached(tabId: number): void {
  if (!state.attachedTabIds.includes(tabId)) {
    throw new Error(`Tab ${tabId} is not attached.`);
  }
}

async function executeInTab<T>(
  tabId: number,
  func: (...args: never[]) => T | Promise<T>,
  args: unknown[] = [],
): Promise<T> {
  return executeTabScript(tabId, func, args);
}

export async function runTool(tool: string, args: Record<string, unknown>): Promise<unknown> {
  if (tool === "list_attached_tabs") {
    return { tabs: await currentAttachedTabs() };
  }

  const tabId = Number(args.tabId);
  assertAttached(tabId);
  const guards = guardsForTab(tabId);
  if (tool !== "describe_click_target") {
    const decision = evaluateToolGuardrails(tool, guards);
    if (!decision.allowed) {
      throw new Error(decision.reason);
    }
  }

  const tab = await chrome.tabs.get(tabId);
  const cursorTarget = {
    ref: optionalScriptString(args.ref),
    selector: optionalScriptString(args.selector),
    click: tool === "click",
  };
  if (tool !== "describe_click_target") {
    await showTabCursor(tabId, tool, cursorTarget);
  }

  switch (tool) {
    case "describe_click_target": {
      const ref = optionalScriptString(args.ref);
      const selector = optionalScriptString(args.selector);
      return executeInTab(
        tabId,
        (innerRef: string | null, innerSelector: string | null) => {
          const api = (globalThis as unknown as {
            grokEdgeMcp?: {
              resolveTarget: (ref?: string | null, selector?: string | null) => Element;
              describeClickTarget: (element: Element) => unknown;
            };
          }).grokEdgeMcp;
          if (!api) {
            throw new Error("Page helpers are not injected.");
          }
          return api.describeClickTarget(api.resolveTarget(innerRef, innerSelector));
        },
        [ref, selector],
      );
    }
    case "get_tab_info":
      return {
        tabId,
        title: tab.title ?? "",
        url: tab.url ?? "",
        origin: originFromUrl(tab.url ?? ""),
        readOnly: guards.readOnly,
        noSubmit: guards.noSubmit,
      };
    case "focus_tab":
      await chrome.tabs.update(tabId, { active: true });
      if (tab.windowId !== undefined) {
        await chrome.windows.update(tab.windowId, { focused: true });
      }
      return { focused: true, tabId };
    case "screenshot_tab": {
      await chrome.tabs.update(tabId, { active: true });
      const dataUrl = await chrome.tabs.captureVisibleTab(tab.windowId, { format: "png" });
      const data = dataUrl.replace(/^data:image\/png;base64,/, "");
      return { data, mimeType: "image/png" };
    }
    case "get_page_snapshot":
      return executeInTab(tabId, () => {
        const api = (globalThis as unknown as { grokEdgeMcp?: { collectSnapshot: () => unknown } }).grokEdgeMcp;
        if (!api) {
          throw new Error("Page helpers are not injected.");
        }
        return api.collectSnapshot();
      });
    case "get_page_text":
      return executeInTab(tabId, () => ({
        title: document.title,
        url: location.href,
        text: (document.body?.innerText ?? "").slice(0, 50_000),
      }));
    case "get_console_errors":
      return executeInTab(tabId, () => {
        const api = (globalThis as unknown as { grokEdgeMcp?: { consoleErrors: unknown[] } }).grokEdgeMcp;
        return { errors: api?.consoleErrors ?? [] };
      });
    case "navigate_tab": {
      const url = String(args.url ?? "");
      pendingNavigateCursor.add(tabId);
      await chrome.tabs.update(tabId, { url });
      return { tabId, url };
    }
    case "click": {
      const ref = optionalScriptString(args.ref);
      const selector = optionalScriptString(args.selector);
      const target = await executeInTab(
        tabId,
        (innerRef: string | null, innerSelector: string | null) => {
          const api = (globalThis as unknown as {
            grokEdgeMcp?: {
              resolveTarget: (ref?: string | null, selector?: string | null) => Element;
              describeClickTarget: (element: Element) => {
                tagName: string;
                type: string;
                insideForm: boolean;
                role: string;
                text: string;
              };
            };
          }).grokEdgeMcp;
          if (!api) {
            throw new Error("Page helpers are not injected.");
          }
          return api.describeClickTarget(api.resolveTarget(innerRef, innerSelector));
        },
        [ref, selector],
      );
      if (!target || typeof target !== "object") {
        throw new Error(selector ? `No element matched selector ${selector}` : "No element matched the given ref or selector.");
      }
      const clickDecision = evaluateClickGuardrails(guards, target);
      if (!clickDecision.allowed) {
        throw new Error(clickDecision.reason);
      }
      await executeInTab(
        tabId,
        (innerRef: string | null, innerSelector: string | null) => {
          const api = (globalThis as unknown as {
            grokEdgeMcp?: {
              resolveTarget: (ref?: string | null, selector?: string | null) => Element;
              clickElement: (element: Element) => void;
            };
          }).grokEdgeMcp;
          if (!api) {
            throw new Error("Page helpers are not injected.");
          }
          api.clickElement(api.resolveTarget(innerRef, innerSelector));
        },
        [ref, selector],
      );
      return { clicked: true, tabId };
    }
    case "type_text": {
      const ref = optionalScriptString(args.ref);
      const selector = optionalScriptString(args.selector);
      const text = String(args.text ?? "");
      const clear = Boolean(args.clear ?? false);
      await executeInTab(
        tabId,
        (innerRef: string | null, innerSelector: string | null, innerText: string, innerClear: boolean) => {
          const api = (globalThis as unknown as {
            grokEdgeMcp?: {
              resolveTarget: (ref?: string | null, selector?: string | null) => Element;
              typeIntoElement: (element: Element, text: string, clear: boolean) => void;
            };
          }).grokEdgeMcp;
          if (!api) {
            throw new Error("Page helpers are not injected.");
          }
          api.typeIntoElement(api.resolveTarget(innerRef, innerSelector), innerText, innerClear);
        },
        [ref, selector, text, clear],
      );
      return { typed: true, tabId };
    }
    case "select_option": {
      const ref = optionalScriptString(args.ref);
      const selector = optionalScriptString(args.selector);
      const value = String(args.value ?? "");
      await executeInTab(
        tabId,
        (innerRef: string | null, innerSelector: string | null, innerValue: string) => {
          const api = (globalThis as unknown as {
            grokEdgeMcp?: {
              resolveTarget: (ref?: string | null, selector?: string | null) => Element;
              selectOption: (element: Element, value: string) => void;
            };
          }).grokEdgeMcp;
          if (!api) {
            throw new Error("Page helpers are not injected.");
          }
          api.selectOption(api.resolveTarget(innerRef, innerSelector), innerValue);
        },
        [ref, selector, value],
      );
      return { selected: true, tabId };
    }
    case "press_key": {
      const key = String(args.key ?? "");
      const ref = optionalScriptString(args.ref);
      const selector = optionalScriptString(args.selector);
      const activeInForm = await executeInTab(tabId, () => {
        const active = document.activeElement;
        return Boolean(active && active.closest("form"));
      });
      const keyDecision = evaluateKeyGuardrails(guards, key, activeInForm);
      if (!keyDecision.allowed) {
        throw new Error(keyDecision.reason);
      }
      await executeInTab(
        tabId,
        (innerKey: string, innerRef: string | null, innerSelector: string | null) => {
          const api = (globalThis as unknown as {
            grokEdgeMcp?: {
              resolveTarget: (ref?: string | null, selector?: string | null) => Element;
              pressKey: (element: Element | null, key: string) => void;
            };
          }).grokEdgeMcp;
          if (!api) {
            throw new Error("Page helpers are not injected.");
          }
          const element = innerRef || innerSelector ? api.resolveTarget(innerRef, innerSelector) : null;
          api.pressKey(element, innerKey);
        },
        [key, ref, selector],
      );
      return { pressed: key, tabId };
    }
    case "scroll": {
      const direction = (args.direction as "up" | "down" | "left" | "right" | undefined) ?? "down";
      const amount = typeof args.amount === "number" ? args.amount : 600;
      const ref = optionalScriptString(args.ref);
      const selector = optionalScriptString(args.selector);
      await executeInTab(
        tabId,
        (
          innerDirection: "up" | "down" | "left" | "right",
          innerAmount: number,
          innerRef: string | null,
          innerSelector: string | null,
        ) => {
          const api = (globalThis as unknown as {
            grokEdgeMcp?: {
              resolveTarget: (ref?: string | null, selector?: string | null) => Element;
              scrollPage: (options: {
                direction?: "up" | "down" | "left" | "right";
                amount?: number;
                element?: Element | null;
              }) => void;
            };
          }).grokEdgeMcp;
          if (!api) {
            throw new Error("Page helpers are not injected.");
          }
          const element = innerRef || innerSelector ? api.resolveTarget(innerRef, innerSelector) : null;
          api.scrollPage({ direction: innerDirection, amount: innerAmount, element });
        },
        [direction, amount, ref, selector],
      );
      return { scrolled: true, tabId };
    }
    case "wait_for": {
      const timeoutMs = typeof args.timeoutMs === "number" ? args.timeoutMs : 8_000;
      const started = Date.now();
      while (Date.now() - started < timeoutMs) {
        const found = await executeInTab(
          tabId,
          (text: string | null, selector: string | null, ref: string | null) => {
            const api = (globalThis as unknown as {
              grokEdgeMcp?: {
                pageHasWaitTarget: (options: {
                  text?: string | null;
                  selector?: string | null;
                  ref?: string | null;
                }) => boolean;
              };
            }).grokEdgeMcp;
            if (!api) {
              throw new Error("Page helpers are not injected.");
            }
            return api.pageHasWaitTarget({ text, selector, ref });
          },
          [optionalScriptString(args.text), optionalScriptString(args.selector), optionalScriptString(args.ref)],
        );
        if (found) {
          return { found: true, tabId };
        }
        await new Promise((resolve) => setTimeout(resolve, 200));
      }
      throw new Error("wait_for timed out.");
    }
    default:
      throw new Error(`Unsupported tool ${tool}`);
  }
}

async function handleToolCall(id: string, tool: string, args: Record<string, unknown>): Promise<void> {
  try {
    const result = await runTool(tool, args);
    send({ type: "tool_result", id, ok: true, result });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    send({ type: "tool_result", id, ok: false, error: message });
  }
}

function scheduleReconnect(): void {
  if (reconnectTimer) {
    return;
  }
  const delay = nextBackoffMs(reconnectAttempt);
  reconnectAttempt += 1;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = undefined;
    void connect();
  }, delay);
}

function setInstallState(next: BridgeInstallState, error = ""): void {
  state.installState = next;
  if (error) {
    state.lastError = error;
  }
}

async function refreshNativeStatus(): Promise<boolean> {
  const response = await sendNative({ type: "status" });
  if (!response.ok) {
    state.nativeHostInstalled = response.error !== "needs_install";
    if (response.error === "needs_install") {
      setInstallState(state.token ? "not_running" : "needs_install", state.token ? "The local bridge is not running." : "");
      return false;
    }
    setInstallState("not_running", response.error ?? "Unable to reach the local bridge helper.");
    return false;
  }
  state.nativeHostInstalled = true;
  if (response.status) {
    state.mcpUrl = response.status.mcpUrl;
    state.wsPort = response.status.wsPort;
    state.mcpPort = response.status.mcpPort;
    state.mcpHost = response.status.mcpHost;
    state.bindMode = response.status.bindMode;
    state.mcpHostSource = response.status.mcpHostSource ?? "unknown";
    state.wsUrl = response.status.wsUrl;
  }
  return Boolean(response.status?.running);
}

async function pairFromNativeHost(): Promise<boolean> {
  const response = await sendNative({ type: "get_pairing" });
  if (!response.ok || !response.pairing) {
    return false;
  }
  state.nativeHostInstalled = true;
  state.token = response.pairing.extensionToken;
  state.wsUrl = response.pairing.wsUrl;
  state.mcpUrl = response.pairing.mcpUrl;
  state.mcpToken = response.pairing.mcpToken;
  state.wsPort = response.pairing.wsPort;
  state.mcpPort = response.pairing.mcpPort;
  state.mcpHost = response.pairing.mcpHost;
  state.bindMode = response.pairing.bindMode;
  state.mcpHostSource = response.pairing.mcpHostSource ?? response.status?.mcpHostSource ?? "unknown";
  await saveState();
  return true;
}

async function ensureBridgeAndPair(): Promise<void> {
  setInstallState("connecting");
  const running = await refreshNativeStatus();
  if (state.nativeHostInstalled) {
    if (!running) {
      await sendNative({ type: "ensure_running" });
    }
    await pairFromNativeHost();
    await refreshNativeStatus();
  }
}

async function connect(): Promise<void> {
  if (connecting) {
    return;
  }
  if (!state.token) {
    await ensureBridgeAndPair();
  }
  if (!state.token) {
    state.connected = false;
    if (!state.nativeHostInstalled) {
      setInstallState(
        "needs_install",
        "Install the local bridge once, then reload this extension. Open Settings for the installer steps.",
      );
    } else {
      setInstallState("needs_pairing", "The extension could not pair with the local bridge.");
    }
    return;
  }
  connecting = true;
  try {
    socket?.close();
    const url = new URL(state.wsUrl);
    if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
      throw new Error("The extension only connects to a localhost bridge.");
    }
    url.searchParams.set("token", state.token);
    const ws = new WebSocket(url);
    socket = ws;
    ws.addEventListener("open", () => {
      state.connected = true;
      state.lastError = "";
      reconnectAttempt = 0;
      setInstallState("connected");
      send({ type: "hello", token: state.token, extensionVersion: PRODUCT_VERSION });
      void publishTabs();
    });
    ws.addEventListener("message", (event) => {
      const message = JSON.parse(String(event.data)) as BridgeToExtensionMessage;
      if (message.type === "ping") {
        send({ type: "pong" });
      } else if (message.type === "request_tabs") {
        void publishTabs();
      } else if (message.type === "tool_call") {
        void handleToolCall(message.id, message.tool, message.args);
      } else if (message.type === "hello_error") {
        state.lastError = message.reason;
      } else if (message.type === "audit") {
        state.recentAudit = message.entries;
        void saveState();
      }
    });
    ws.addEventListener("close", () => {
      state.connected = false;
      if (state.installState === "connected") {
        setInstallState(state.nativeHostInstalled ? "not_running" : "needs_install");
      }
      if (socket === ws) {
        socket = undefined;
      }
      scheduleReconnect();
    });
    ws.addEventListener("error", () => {
      state.lastError = "Unable to reach the local bridge on this computer.";
      setInstallState(state.nativeHostInstalled ? "not_running" : "needs_install", state.lastError);
    });
  } catch (error) {
    state.connected = false;
    state.lastError = error instanceof Error ? error.message : String(error);
    scheduleReconnect();
  } finally {
    connecting = false;
  }
}

async function uiSnapshot(): Promise<UiSnapshot> {
  const tabs = await chrome.tabs.query({});
  const uiTabs: UiTab[] = [];
  for (const tab of tabs) {
    if (tab.id === undefined) {
      continue;
    }
    const guards = guardsForTab(tab.id);
    uiTabs.push({
      tabId: tab.id,
      windowId: tab.windowId,
      title: tab.title ?? "(untitled)",
      url: tab.url ?? "",
      attached: state.attachedTabIds.includes(tab.id),
      readOnly: guards.readOnly,
      noSubmit: guards.noSubmit,
    });
  }
  return {
    state,
    tabs: uiTabs,
    attached: await currentAttachedTabs(),
  };
}

export async function handleUi(request: UiRequest): Promise<UiSnapshot> {
  switch (request.type) {
    case "get_snapshot":
      break;
    case "save_pairing":
      state.token = request.token.trim();
      state.wsUrl = request.wsUrl.trim() || DEFAULT_WS_URL;
      await saveState();
      await connect();
      break;
    case "attach":
      await attachTab(request.tabId);
      break;
    case "detach":
      await detachTab(request.tabId);
      break;
    case "detach_all":
      await detachAll();
      break;
    case "set_global_guards":
      state.globalGuards = { readOnly: request.readOnly, noSubmit: request.noSubmit };
      await publishTabs();
      break;
    case "set_tab_override": {
      const current = state.tabOverrides[String(request.tabId)] ?? {};
      const next: TabOverride = { ...current };
      if (request.readOnly !== undefined) {
        next.readOnly = request.readOnly;
      }
      if (request.noSubmit !== undefined) {
        next.noSubmit = request.noSubmit;
      }
      state.tabOverrides[String(request.tabId)] = next;
      await publishTabs();
      break;
    }
    case "set_page_indicator":
      state.showPageIndicator = request.enabled;
      await saveState();
      break;
    case "set_attach_border":
      state.showAttachBorder = request.enabled;
      await saveState();
      for (const tabId of state.attachedTabIds) {
        try {
          if (!request.enabled) {
            await executeScriptSafe({
              target: { tabId },
              func: () => {
                const api = (globalThis as unknown as { grokEdgeMcp?: { removeAttachFrame?: () => void } }).grokEdgeMcp;
                api?.removeAttachFrame?.();
                document.getElementById("grok-edge-mcp-attach-frame")?.remove();
              },
            });
          } else if (await canScriptTab(tabId)) {
            await injectHelpers(tabId);
          }
        } catch {
          // Restricted or closed tabs must not block the border toggle.
        }
      }
      break;
    case "set_bot_cursor":
      state.showBotCursor = request.enabled;
      await saveState();
      if (!request.enabled) {
        await removeCursorsFromAttachedTabs();
      }
      break;
    case "set_bot_cursor_size":
      state.botCursorSize = request.size;
      await saveState();
      break;
    case "set_bot_cursor_style":
      state.botCursorStyle = request.style;
      await saveState();
      break;
    case "set_bot_cursor_idle_ms":
      state.botCursorIdleMs = Math.min(60000, Math.max(5000, Math.round(request.idleMs)));
      await saveState();
      break;
    case "reconnect":
      await ensureBridgeAndPair();
      await connect();
      break;
    case "start_bridge": {
      const started = await sendNative({ type: "ensure_running" });
      if (!started.ok) {
        state.lastError =
          started.error === "needs_install"
            ? "Install the local bridge once, then reload this extension."
            : (started.error ?? "The bridge did not start.");
        setInstallState(started.error === "needs_install" ? "needs_install" : "not_running", state.lastError);
      } else {
        await pairFromNativeHost();
        await connect();
      }
      break;
    }
    case "open_options":
      await chrome.runtime.openOptionsPage();
      break;
    case "save_settings": {
      const saved = await sendNative({
        type: "update_settings",
        wsPort: request.wsPort,
        mcpPort: request.mcpPort,
        bindMode: request.bindMode,
        mcpHost: request.mcpHost,
      });
      if (!saved.ok) {
        throw new Error(saved.error ?? "Could not save bridge settings.");
      }
      await pairFromNativeHost();
      await connect();
      break;
    }
    case "rotate_tokens": {
      const rotated = await sendNative({ type: "rotate_tokens" });
      if (!rotated.ok) {
        throw new Error(rotated.error ?? "Could not rotate tokens.");
      }
      await pairFromNativeHost();
      await connect();
      break;
    }
    case "copy_mcp_token":
      break;
  }
  return uiSnapshot();
}

async function snapshotAfterUiError(error: unknown): Promise<UiSnapshot> {
  state.lastError = error instanceof Error ? error.message : String(error);
  try {
    return await uiSnapshot();
  } catch {
    return {
      state: { ...state, lastError: state.lastError },
      tabs: [],
      attached: [],
    };
  }
}

chrome.runtime.onMessage.addListener((message: UiRequest, _sender, sendResponse) => {
  void handleUi(message)
    .then(sendResponse)
    .catch((error: unknown) => {
      void snapshotAfterUiError(error).then(sendResponse);
    });
  return true;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  if (state.attachedTabIds.includes(tabId)) {
    void detachTab(tabId).catch((error: unknown) => {
      state.lastError = error instanceof Error ? error.message : String(error);
    });
  }
});

chrome.tabs.onUpdated.addListener((tabId, changeInfo) => {
  if (state.attachedTabIds.includes(tabId) && changeInfo.status === "complete") {
    void (async () => {
      try {
        if (await canScriptTab(tabId)) {
          await injectHelpers(tabId);
          if (pendingNavigateCursor.has(tabId)) {
            pendingNavigateCursor.delete(tabId);
            await showTabCursor(tabId, "navigate_tab");
          }
        }
      } catch {
        // Restricted, discarded, or closed tabs must never crash the service worker.
      }
      try {
        await publishTabs();
      } catch (error) {
        state.lastError = error instanceof Error ? error.message : String(error);
      }
    })();
  }
});

chrome.alarms.create("keepalive", { periodInMinutes: 0.5 });
chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name === "keepalive") {
    if (!state.connected) {
      void ensureBridgeAndPair().then(() => connect());
    } else {
      send({ type: "pong" });
      void publishTabs();
    }
  }
});

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
});

export function setAttachedTabsForTest(tabIds: number[], options?: { readOnly?: boolean; showBotCursor?: boolean }): void {
  state.attachedTabIds = [...tabIds];
  state.globalGuards = { readOnly: options?.readOnly ?? false, noSubmit: false };
  state.showBotCursor = options?.showBotCursor ?? false;
}

void loadState().then(async () => {
  for (const tabId of state.attachedTabIds) {
    try {
      if (await canScriptTab(tabId)) {
        await injectHelpers(tabId);
      }
    } catch {
      // Tab may be restricted or closed.
    }
  }
  await refreshBadges();
  await ensureBridgeAndPair();
  await connect();
});
