import type { UiRequest, UiSnapshot } from "./types.js";

async function send(request: UiRequest): Promise<UiSnapshot> {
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

export function mountUi(root: HTMLElement): void {
  const render = async () => {
    const snapshot = await send({ type: "get_snapshot" });
    root.replaceChildren();

    const header = el("header", "header");
    header.append(el("h1", "", "Grok Edge MCP"), el("p", "muted", "Attach only the tabs an assistant may see."));
    root.append(header);

    const status = el("section", "card");
    status.append(
      el("div", snapshot.state.connected ? "status ok" : "status bad", snapshot.state.connected ? "Bridge connected" : "Bridge disconnected"),
    );
    if (snapshot.state.lastError) {
      status.append(el("p", "muted", snapshot.state.lastError));
    }
    const token = el("input");
    token.type = "password";
    token.placeholder = "Extension bearer token";
    token.value = snapshot.state.token;
    const wsUrl = el("input");
    wsUrl.value = snapshot.state.wsUrl;
    const save = el("button", "primary", "Save and connect");
    save.addEventListener("click", () => {
      void send({ type: "save_pairing", token: token.value, wsUrl: wsUrl.value }).then(render);
    });
    status.append(token, wsUrl, save);
    root.append(status);

    const guards = el("section", "card");
    guards.append(el("h2", "", "Guardrails"));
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
    guards.append(readOnly, noSubmit, indicator);
    root.append(guards);

    const kill = el("button", "danger", "Detach all (kill switch)");
    kill.addEventListener("click", () => {
      void send({ type: "detach_all" }).then(render);
    });
    root.append(kill);

    const list = el("section", "card");
    list.append(el("h2", "", "Tabs"));
    for (const tab of snapshot.tabs) {
      const row = el("div", "tab");
      row.append(el("strong", "", tab.title), el("div", "muted", tab.url));
      const actions = el("div", "actions");
      if (tab.attached) {
        const detach = el("button", "", "Detach");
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
        attach.addEventListener("click", () => {
          void send({ type: "attach", tabId: tab.tabId }).then(render);
        });
        actions.append(attach);
      }
      row.append(actions);
      list.append(row);
    }
    root.append(list);

    const audit = el("section", "card");
    audit.append(el("h2", "", "Recent bridge activity"));
    if (snapshot.state.recentAudit.length === 0) {
      audit.append(el("p", "muted", "No MCP tool calls recorded yet."));
    } else {
      for (const entry of snapshot.state.recentAudit.slice(0, 12)) {
        const line = `${entry.allowed ? "allowed" : "blocked"} · ${entry.tool}${entry.tabId !== undefined ? ` · tab ${entry.tabId}` : ""}`;
        audit.append(el("div", "muted", `${entry.timestamp} — ${line} — ${entry.reason}`));
      }
    }
    root.append(audit);
  };

  void render();
  setInterval(() => {
    void render();
  }, 2000);
}
