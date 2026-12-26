import type { UiRequest, UiSnapshot } from "./types.js";

export interface MountUiOptions {
  pollMs?: number;
  send?: (request: UiRequest) => Promise<UiSnapshot>;
}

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

export function mountUi(root: HTMLElement, options: MountUiOptions = {}): () => void {
  const send = options.send ?? defaultSend;
  const pollMs = options.pollMs ?? 2000;

  let draftToken: string | undefined;
  let draftWsUrl: string | undefined;
  let pairingDirty = false;
  let built = false;

  const statusLine = el("div", "status bad", "Bridge disconnected");
  const errorLine = el("p", "muted");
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

  const renderDynamic = (snapshot: UiSnapshot) => {
    statusLine.className = snapshot.state.connected ? "status ok" : "status bad";
    statusLine.textContent = snapshot.state.connected ? "Bridge connected" : "Bridge disconnected";
    errorLine.textContent = snapshot.state.lastError;
    errorLine.hidden = snapshot.state.lastError === "";

    guards.replaceChildren(el("h2", "", "Guardrails"));
    const readOnly = el("label", "row");
    const readOnlyInput = el("input");
    readOnlyInput.type = "checkbox";
    readOnlyInput.checked = snapshot.state.globalGuards.readOnly;
    readOnly.append(readOnlyInput, document.createTextNode(" Global read-only"));
    const noSubmit = el("label", "row");
    const noSubmitInput = el("input");
    noSubmitInput.type = "checkbox";
    noSubmitInput.checked = snapshot.state.globalGuards.noSubmit;
    noSubmit.append(noSubmitInput, document.createTextNode(" Global no-submit"));
    const applyGuards = () => {
      void send({
        type: "set_global_guards",
        readOnly: readOnlyInput.checked,
        noSubmit: noSubmitInput.checked,
      }).then(render);
    };
    readOnlyInput.addEventListener("change", applyGuards);
    noSubmitInput.addEventListener("change", applyGuards);
    const indicator = el("label", "row");
    const indicatorInput = el("input");
    indicatorInput.type = "checkbox";
    indicatorInput.checked = snapshot.state.showPageIndicator;
    indicator.append(indicatorInput, document.createTextNode(" Show page indicator"));
    indicatorInput.addEventListener("change", () => {
      void send({ type: "set_page_indicator", enabled: indicatorInput.checked }).then(render);
    });
    const cursor = el("label", "row");
    const cursorInput = el("input");
    cursorInput.type = "checkbox";
    cursorInput.id = "toggle-bot-cursor";
    cursorInput.checked = snapshot.state.showBotCursor;
    cursor.append(cursorInput, document.createTextNode(" Show animated bot cursor"));
    cursorInput.addEventListener("change", () => {
      void send({ type: "set_bot_cursor", enabled: cursorInput.checked }).then(render);
    });
    guards.append(readOnly, noSubmit, indicator, cursor);

    tabs.replaceChildren(el("h2", "", "Tabs"));
    for (const tab of snapshot.tabs) {
      const row = el("div", "tab");
      row.append(el("strong", "", tab.title), el("div", "muted", tab.url));
      const actions = el("div", "actions");
      if (tab.attached) {
        const detach = el("button", "", "Detach");
        detach.type = "button";
        detach.addEventListener("click", () => {
          void send({ type: "detach", tabId: tab.tabId }).then(render);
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
          void send({
            type: "set_tab_override",
            tabId: tab.tabId,
            readOnly: tabReadOnlyInput.checked,
            noSubmit: tabNoSubmitInput.checked,
          }).then(render);
        };
        tabReadOnlyInput.addEventListener("change", applyTab);
        tabNoSubmitInput.addEventListener("change", applyTab);
        actions.append(detach, tabReadOnly, tabNoSubmit);
      } else {
        const attach = el("button", "primary", "Attach");
        attach.type = "button";
        attach.addEventListener("click", () => {
          void send({ type: "attach", tabId: tab.tabId }).then(render);
        });
        actions.append(attach);
      }
      row.append(actions);
      tabs.append(row);
    }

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

  const render = async () => {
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
      status.append(statusLine, errorLine, pairingForm);
      root.replaceChildren(header, status, guards, kill, tabs, audit);
      built = true;
    }
    syncPairingFields(snapshot);
    renderDynamic(snapshot);
  };

  pairingForm.addEventListener("submit", (event) => {
    event.preventDefault();
    const nextToken = token.value;
    const nextWsUrl = wsUrl.value;
    draftToken = nextToken;
    draftWsUrl = nextWsUrl;
    void send({ type: "save_pairing", token: nextToken, wsUrl: nextWsUrl }).then((snapshot) => {
      pairingDirty = false;
      draftToken = snapshot.state.token;
      draftWsUrl = snapshot.state.wsUrl;
      return render();
    });
  });

  kill.addEventListener("click", () => {
    void send({ type: "detach_all" }).then(render);
  });

  void render();
  const timer = setInterval(() => {
    void render();
  }, pollMs);

  return () => {
    clearInterval(timer);
  };
}
