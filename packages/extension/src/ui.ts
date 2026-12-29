import { isScriptableUrl } from "./scriptable-url.js";
import type { UiRequest, UiSnapshot, UiTab } from "./types.js";

export interface MountUiOptions {
  pollMs?: number;
  send?: (request: UiRequest) => Promise<UiSnapshot>;
}

const UI_TIMEOUT_MS = 8000;
const RESTRICTED_PAGE_REASON = "Edge doesn't allow extensions to control this page.";

async function defaultSend(request: UiRequest): Promise<UiSnapshot> {
  return chrome.runtime.sendMessage(request) as Promise<UiSnapshot>;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className?: string, text?: string): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) {
    node.className = className;
  }
  if (text) {
    node.textContent = text;
  }
  return node;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error("The extension did not respond. Try again.")), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error instanceof Error ? error : new Error(String(error)));
      },
    );
  });
}

function statusCopy(snapshot: UiSnapshot): { className: string; text: string } {
  if (snapshot.state.connected) {
    return { className: "status ok", text: "Bridge connected" };
  }
  if (snapshot.state.installState === "needs_install") {
    return { className: "status bad", text: "Bridge needs install" };
  }
  if (snapshot.state.installState === "connecting") {
    return { className: "status warn", text: "Connecting to the bridge…" };
  }
  if (snapshot.state.installState === "needs_pairing") {
    return { className: "status bad", text: "Bridge needs pairing" };
  }
  return { className: "status bad", text: "Bridge not running" };
}

export function mountUi(root: HTMLElement, options: MountUiOptions = {}): () => void {
  const sendRaw = options.send ?? defaultSend;
  const pollMs = options.pollMs ?? 2000;

  let draftToken: string | undefined;
  let draftWsUrl: string | undefined;
  let pairingDirty = false;
  let built = false;
  let guardsBuilt = false;
  let lastTabsKey = "";
  let lastAuditKey = "";
  let busy = false;
  let readOnlyInput: HTMLInputElement | undefined;
  let noSubmitInput: HTMLInputElement | undefined;
  let indicatorInput: HTMLInputElement | undefined;
  let cursorInput: HTMLInputElement | undefined;

  const statusLine = el("div", "status bad", "Bridge disconnected");
  const errorLine = el("p", "muted");
  const mcpLine = el("p", "muted");
  const installHelp = el("p", "muted");
  const startBridge = el("button", "primary", "Start bridge");
  startBridge.type = "button";
  startBridge.id = "start-bridge";
  const openSettings = el("button", "", "Settings");
  openSettings.type = "button";
  openSettings.id = "open-settings";

  const token = el("input");
  token.type = "password";
  token.id = "pairing-token";
  token.name = "token";
  token.placeholder = "Extension bearer token";
  token.autocomplete = "off";
  token.spellcheck = false;

  const wsUrl = el("input");
  wsUrl.id = "pairing-ws-url";
  wsUrl.name = "wsUrl";
  wsUrl.autocomplete = "off";
  wsUrl.spellcheck = false;

  const save = el("button", "primary", "Save and connect");
  save.type = "submit";
  save.id = "pairing-save";

  const pairingForm = el("form", "pairing-form");
  pairingForm.append(token, wsUrl, save);

  const guards = el("section", "card");
  const kill = el("button", "danger", "Detach all (kill switch)");
  kill.type = "button";
  const tabs = el("section", "card");
  const audit = el("section", "card");

  const send = async (request: UiRequest): Promise<UiSnapshot> => withTimeout(sendRaw(request), UI_TIMEOUT_MS);

  const markPairingDirty = () => {
    pairingDirty = true;
    draftToken = token.value;
    draftWsUrl = wsUrl.value;
  };

  token.addEventListener("input", markPairingDirty);
  token.addEventListener("paste", () => {
    queueMicrotask(markPairingDirty);
  });
  wsUrl.addEventListener("input", markPairingDirty);
  wsUrl.addEventListener("paste", () => {
    queueMicrotask(markPairingDirty);
  });

  const pairingHasFocus = () => document.activeElement === token || document.activeElement === wsUrl;

  const syncPairingFields = (snapshot: UiSnapshot) => {
    if (pairingDirty || pairingHasFocus()) {
      if (draftToken !== undefined) {
        token.value = draftToken;
      }
      if (draftWsUrl !== undefined) {
        wsUrl.value = draftWsUrl;
      }
      return;
    }
    token.value = snapshot.state.token;
    wsUrl.value = snapshot.state.wsUrl;
  };

  const tabsKey = (snapshotTabs: UiTab[]): string =>
    JSON.stringify(
      snapshotTabs.map((tab) => ({
        tabId: tab.tabId,
        title: tab.title,
        url: tab.url,
        attached: tab.attached,
        readOnly: tab.readOnly,
        noSubmit: tab.noSubmit,
        scriptable: isScriptableUrl(tab.url),
      })),
    );

  const auditKey = (snapshot: UiSnapshot): string => JSON.stringify(snapshot.state.recentAudit.slice(0, 12));

  const syncCheckbox = (input: HTMLInputElement | undefined, checked: boolean) => {
    if (!input || document.activeElement === input) {
      return;
    }
    input.checked = checked;
  };

  const runAction = async (request: UiRequest): Promise<void> => {
    if (busy) {
      return;
    }
    busy = true;
    try {
      const snapshot = await send(request);
      renderSnapshot(snapshot);
    } catch (error) {
      errorLine.hidden = false;
      errorLine.textContent = error instanceof Error ? error.message : String(error);
    } finally {
      busy = false;
    }
  };

  const ensureGuards = (snapshot: UiSnapshot) => {
    if (!guardsBuilt) {
      guards.replaceChildren(el("h2", "", "Guardrails"));
      const readOnly = el("label", "row");
      readOnlyInput = el("input");
      readOnlyInput.type = "checkbox";
      readOnlyInput.id = "toggle-global-read-only";
      readOnly.append(readOnlyInput, document.createTextNode(" Global read-only"));
      const noSubmit = el("label", "row");
      noSubmitInput = el("input");
      noSubmitInput.type = "checkbox";
      noSubmitInput.id = "toggle-global-no-submit";
      noSubmit.append(noSubmitInput, document.createTextNode(" Global no-submit"));
      const applyGuards = () => {
        void runAction({
          type: "set_global_guards",
          readOnly: Boolean(readOnlyInput?.checked),
          noSubmit: Boolean(noSubmitInput?.checked),
        });
      };
      readOnlyInput.addEventListener("change", applyGuards);
      noSubmitInput.addEventListener("change", applyGuards);
      const indicator = el("label", "row");
      indicatorInput = el("input");
      indicatorInput.type = "checkbox";
      indicatorInput.id = "toggle-page-indicator";
      indicator.append(indicatorInput, document.createTextNode(" Show page indicator"));
      indicatorInput.addEventListener("change", () => {
        void runAction({ type: "set_page_indicator", enabled: Boolean(indicatorInput?.checked) });
      });
      const cursor = el("label", "row");
      cursorInput = el("input");
      cursorInput.type = "checkbox";
      cursorInput.id = "toggle-bot-cursor";
      cursor.append(cursorInput, document.createTextNode(" Show animated bot cursor"));
      cursorInput.addEventListener("change", () => {
        void runAction({ type: "set_bot_cursor", enabled: Boolean(cursorInput?.checked) });
      });
      guards.append(readOnly, noSubmit, indicator, cursor);
      guardsBuilt = true;
    }
    syncCheckbox(readOnlyInput, snapshot.state.globalGuards.readOnly);
    syncCheckbox(noSubmitInput, snapshot.state.globalGuards.noSubmit);
    syncCheckbox(indicatorInput, snapshot.state.showPageIndicator);
    syncCheckbox(cursorInput, snapshot.state.showBotCursor);
  };

  const renderTabs = (snapshot: UiSnapshot) => {
    const nextKey = tabsKey(snapshot.tabs);
    if (nextKey === lastTabsKey) {
      return;
    }
    lastTabsKey = nextKey;
    tabs.replaceChildren(el("h2", "", "Tabs"));
    for (const tab of snapshot.tabs) {
      const row = el("div", "tab");
      row.append(el("strong", "", tab.title), el("div", "muted", tab.url));
      const actions = el("div", "actions");
      if (tab.attached) {
        const detach = el("button", "", "Detach");
        detach.type = "button";
        detach.addEventListener("click", () => {
          void runAction({ type: "detach", tabId: tab.tabId });
        });
        const tabReadOnly = el("label", "row");
        const tabReadOnlyInput = el("input");
        tabReadOnlyInput.type = "checkbox";
        tabReadOnlyInput.checked = tab.readOnly;
        tabReadOnly.append(tabReadOnlyInput, document.createTextNode(" Read-only"));
        const tabNoSubmit = el("label", "row");
        const tabNoSubmitInput = el("input");
        tabNoSubmitInput.type = "checkbox";
        tabNoSubmitInput.checked = tab.noSubmit;
        tabNoSubmit.append(tabNoSubmitInput, document.createTextNode(" No-submit"));
        const applyTab = () => {
          void runAction({
            type: "set_tab_override",
            tabId: tab.tabId,
            readOnly: tabReadOnlyInput.checked,
            noSubmit: tabNoSubmitInput.checked,
          });
        };
        tabReadOnlyInput.addEventListener("change", applyTab);
        tabNoSubmitInput.addEventListener("change", applyTab);
        actions.append(detach, tabReadOnly, tabNoSubmit);
      } else {
        const scriptable = isScriptableUrl(tab.url);
        const attach = el("button", "primary", "Attach");
        attach.type = "button";
        attach.disabled = !scriptable;
        attach.title = scriptable ? "Attach this tab" : RESTRICTED_PAGE_REASON;
        if (scriptable) {
          attach.addEventListener("click", () => {
            void runAction({ type: "attach", tabId: tab.tabId });
          });
        }
        actions.append(attach);
        if (!scriptable) {
          actions.append(el("div", "muted", RESTRICTED_PAGE_REASON));
        }
      }
      row.append(actions);
      tabs.append(row);
    }
  };

  const renderAudit = (snapshot: UiSnapshot) => {
    const nextKey = auditKey(snapshot);
    if (nextKey === lastAuditKey) {
      return;
    }
    lastAuditKey = nextKey;
    audit.replaceChildren(el("h2", "", "Recent bridge activity"));
    if (snapshot.state.recentAudit.length === 0) {
      audit.append(el("p", "muted", "No MCP tool calls recorded yet."));
    } else {
      for (const entry of snapshot.state.recentAudit.slice(0, 12)) {
        const line = `${entry.allowed ? "allowed" : "blocked"} · ${entry.tool}${entry.tabId !== undefined ? ` · tab ${entry.tabId}` : ""}`;
        audit.append(el("div", "muted", `${entry.timestamp} — ${line} — ${entry.reason}`));
      }
    }
  };

  const renderDynamic = (snapshot: UiSnapshot) => {
    const status = statusCopy(snapshot);
    statusLine.className = status.className;
    statusLine.textContent = status.text;
    errorLine.textContent = snapshot.state.lastError;
    errorLine.hidden = snapshot.state.lastError === "";
    mcpLine.textContent = snapshot.state.mcpUrl ? `MCP URL: ${snapshot.state.mcpUrl}` : "MCP URL appears after the bridge starts.";
    if (
      snapshot.state.bindMode === "auto" &&
      (snapshot.state.mcpHostSource === "localhost" || snapshot.state.mcpHost === "127.0.0.1")
    ) {
      mcpLine.textContent = `${mcpLine.textContent} MCP only on localhost — Tailscale is off.`;
    }
    installHelp.hidden = snapshot.state.installState !== "needs_install";
    installHelp.textContent =
      "Double-click Install Grok Edge MCP Bridge once, then reload this extension. After that the bridge starts on its own.";
    startBridge.hidden = snapshot.state.connected;
    startBridge.disabled = snapshot.state.installState === "needs_install";
    pairingForm.hidden = snapshot.state.nativeHostInstalled && snapshot.state.connected;
    ensureGuards(snapshot);
    renderTabs(snapshot);
    renderAudit(snapshot);
  };

  const renderSnapshot = (snapshot: UiSnapshot) => {
    syncPairingFields(snapshot);
    renderDynamic(snapshot);
  };

  const render = async () => {
    try {
      const snapshot = await send({ type: "get_snapshot" });
      if (!built) {
        const header = el("header", "header");
        const brand = el("div", "brand");
        const logo = el("img", "brand-icon");
        logo.src = "icons/grok-icon.svg";
        logo.alt = "Grok";
        logo.width = 32;
        logo.height = 32;
        brand.append(logo, el("h1", "", "Grok Edge MCP"));
        header.append(brand, el("p", "muted", "Attach only the tabs an assistant may see."));
        const status = el("section", "card");
        const actions = el("div", "actions");
        actions.append(startBridge, openSettings);
        status.append(statusLine, mcpLine, errorLine, installHelp, actions, pairingForm);
        root.replaceChildren(header, status, guards, kill, tabs, audit);
        built = true;
      }
      renderSnapshot(snapshot);
    } catch (error) {
      errorLine.hidden = false;
      errorLine.textContent = error instanceof Error ? error.message : String(error);
    }
  };

  pairingForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const nextToken = token.value;
    const nextWsUrl = wsUrl.value;
    draftToken = nextToken;
    draftWsUrl = nextWsUrl;
    void send({ type: "save_pairing", token: nextToken, wsUrl: nextWsUrl })
      .then((snapshot) => {
        pairingDirty = false;
        draftToken = snapshot.state.token;
        draftWsUrl = snapshot.state.wsUrl;
        renderSnapshot(snapshot);
      })
      .catch((error: unknown) => {
        errorLine.hidden = false;
        errorLine.textContent = error instanceof Error ? error.message : String(error);
      });
  });

  startBridge.addEventListener("click", () => {
    void runAction({ type: "start_bridge" });
  });
  openSettings.addEventListener("click", () => {
    void runAction({ type: "open_options" });
  });
  kill.addEventListener("click", () => {
    void runAction({ type: "detach_all" });
  });

  void render();
  const timer = setInterval(() => {
    void render();
  }, pollMs);

  return () => {
    clearInterval(timer);
  };
}
