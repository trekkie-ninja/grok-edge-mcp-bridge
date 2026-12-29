import { CURSOR_STYLES, cursorMarkup, normalizeCursorStyle } from "./cursor-art.js";
import type { BindMode, UiSnapshot } from "./types.js";

const root = document.getElementById("app");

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

async function snapshot(): Promise<UiSnapshot> {
  return chrome.runtime.sendMessage({ type: "get_snapshot" }) as Promise<UiSnapshot>;
}

async function send(request: Record<string, unknown>): Promise<UiSnapshot> {
  return chrome.runtime.sendMessage(request) as Promise<UiSnapshot>;
}

function render(current: UiSnapshot): void {
  if (!root) {
    return;
  }
  const header = el("header", "header");
  header.append(el("h1", "", "Grok Edge MCP Bridge"), el("p", "muted", "These settings stay on this computer."));

  const status = el("section", "card");
  status.append(
    el("h2", "", "Bridge"),
    el("p", current.state.connected ? "status ok" : "status bad", current.state.connected ? "Connected" : "Not connected"),
    el("p", "muted", current.state.mcpUrl ? `MCP URL: ${current.state.mcpUrl}` : "MCP URL is unavailable until the bridge starts."),
    el(
      "p",
      "muted",
      current.state.bindMode === "auto" &&
        (current.state.mcpHostSource === "localhost" || current.state.mcpHost === "127.0.0.1")
        ? "MCP only on localhost — Tailscale is off."
        : "",
    ),
    el("p", "muted", current.state.lastError),
  );

  const tokenCard = el("section", "card");
  const tokenValue = el("input");
  tokenValue.type = "password";
  tokenValue.id = "mcp-token";
  tokenValue.readOnly = true;
  tokenValue.value = current.state.mcpToken;
  const reveal = el("button", "", "Show token");
  reveal.type = "button";
  reveal.addEventListener("click", () => {
    tokenValue.type = tokenValue.type === "password" ? "text" : "password";
  });
  const copy = el("button", "primary", "Copy MCP token");
  copy.type = "button";
  copy.addEventListener("click", () => {
    void navigator.clipboard.writeText(current.state.mcpToken);
  });
  const rotate = el("button", "danger", "Rotate tokens");
  rotate.type = "button";
  rotate.addEventListener("click", () => {
    void send({ type: "rotate_tokens" }).then(render);
  });
  tokenCard.append(
    el("h2", "", "MCP token"),
    el("p", "muted", "Remote clients send this as Authorization: Bearer <token>, or GROK_EDGE_MCP_TOKEN."),
    tokenValue,
    reveal,
    copy,
    rotate,
  );

  const form = el("form", "card");
  form.append(el("h2", "", "Network"));
  const wsPort = el("input");
  wsPort.type = "number";
  wsPort.id = "ws-port";
  wsPort.value = String(current.state.wsPort);
  const mcpPort = el("input");
  mcpPort.type = "number";
  mcpPort.id = "mcp-port";
  mcpPort.value = String(current.state.mcpPort);
  const bindMode = el("select");
  bindMode.id = "bind-mode";
  for (const [value, label] of [
    ["localhost", "Local only (default)"],
    ["auto", "Tailscale / remote (opt-in)"],
    ["explicit", "Specific address"],
  ] as Array<[BindMode, string]>) {
    const option = el("option", "", label);
    option.value = value;
    bindMode.append(option);
  }
  bindMode.value = current.state.bindMode;
  const mcpHost = el("input");
  mcpHost.id = "mcp-host";
  mcpHost.placeholder = "100.x.y.z";
  mcpHost.value = current.state.bindMode === "explicit" ? current.state.mcpHost : "";
  const save = el("button", "primary", "Save settings");
  save.type = "submit";
  form.append(
    el("label", "muted", "Extension WebSocket port"),
    wsPort,
    el("label", "muted", "MCP port"),
    mcpPort,
    el("label", "muted", "MCP bind address"),
    el(
      "p",
      "muted",
      "Local only keeps MCP on this computer at 127.0.0.1. Turn on Tailscale / remote only if another device on your tailnet should reach the bridge.",
    ),
    bindMode,
    mcpHost,
    save,
  );
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    void send({
      type: "save_settings",
      wsPort: Number(wsPort.value),
      mcpPort: Number(mcpPort.value),
      bindMode: bindMode.value,
      mcpHost: mcpHost.value,
    }).then(render);
  });

  const cursorCard = el("section", "card");
  const cursorToggle = el("input");
  cursorToggle.type = "checkbox";
  cursorToggle.id = "settings-bot-cursor";
  cursorToggle.checked = current.state.showBotCursor;
  const cursorSize = el("select");
  cursorSize.id = "settings-bot-cursor-size";
  for (const [value, label] of [
    ["large", "Large"],
    ["medium", "Medium"],
    ["small", "Small"],
  ] as Array<["small" | "medium" | "large", string]>) {
    const option = el("option", "", label);
    option.value = value;
    cursorSize.append(option);
  }
  cursorSize.value = current.state.botCursorSize;
  const styleGrid = el("div", "cursor-style-grid");
  styleGrid.id = "settings-bot-cursor-styles";
  const livePreview = el("div", "cursor-live-preview");
  livePreview.id = "settings-bot-cursor-preview";
  const selectedStyle = normalizeCursorStyle(current.state.botCursorStyle);
  for (const style of CURSOR_STYLES) {
    const choice = el("button", style.id === selectedStyle ? "cursor-style selected" : "cursor-style");
    choice.type = "button";
    choice.dataset.style = style.id;
    choice.setAttribute("aria-pressed", style.id === selectedStyle ? "true" : "false");
    const art = el("span", "cursor-style-art");
    art.innerHTML = cursorMarkup(style.id);
    choice.append(art, el("span", "", style.label));
    choice.addEventListener("click", () => {
      void send({ type: "set_bot_cursor_style", style: style.id }).then(render);
    });
    styleGrid.append(choice);
  }
  livePreview.innerHTML = `<div class="cursor-live-stage">${cursorMarkup(selectedStyle)}<span class="cursor-live-pill"><span>G</span> Watching</span></div>`;
  const idleTimeout = el("select");
  idleTimeout.id = "settings-bot-cursor-idle";
  for (const [value, label] of [
    ["10000", "10 seconds"],
    ["15000", "15 seconds"],
    ["18000", "18 seconds"],
    ["20000", "20 seconds"],
    ["30000", "30 seconds"],
  ] as Array<[string, string]>) {
    const option = el("option", "", label);
    option.value = value;
    idleTimeout.append(option);
  }
  idleTimeout.value = String(current.state.botCursorIdleMs);
  cursorToggle.addEventListener("change", () => {
    void send({ type: "set_bot_cursor", enabled: cursorToggle.checked }).then(render);
  });
  cursorSize.addEventListener("change", () => {
    void send({ type: "set_bot_cursor_size", size: cursorSize.value }).then(render);
  });
  idleTimeout.addEventListener("change", () => {
    void send({ type: "set_bot_cursor_idle_ms", idleMs: Number(idleTimeout.value) }).then(render);
  });
  const cursorLabel = el("label", "row");
  cursorLabel.append(cursorToggle, document.createTextNode(" Show animated bot cursor"));
  cursorCard.append(
    el("h2", "", "Agent cursor"),
    el("p", "muted", "The cursor and banner show when a remote assistant is driving an attached tab."),
    cursorLabel,
    el("label", "muted", "Cursor size"),
    cursorSize,
    el("label", "muted", "Cursor style"),
    styleGrid,
    el("label", "muted", "Live preview"),
    livePreview,
    el("label", "muted", "Hide cursor after idle"),
    idleTimeout,
  );

  const borderCard = el("section", "card");
  const borderToggle = el("input");
  borderToggle.type = "checkbox";
  borderToggle.id = "settings-attach-border";
  borderToggle.checked = current.state.showAttachBorder;
  borderToggle.addEventListener("change", () => {
    void send({ type: "set_attach_border", enabled: borderToggle.checked }).then(render);
  });
  const borderLabel = el("label", "row");
  borderLabel.append(borderToggle, document.createTextNode(" Show attached-tab border"));
  borderCard.append(
    el("h2", "", "Attached tab border"),
    el(
      "p",
      "muted",
      "A thin border stays around an attached tab. It pulses while the assistant is working. The Grok Edge MCP attached badge stays in the corner.",
    ),
    borderLabel,
  );

  const install = el("section", "card");
  install.append(
    el("h2", "", "Install and uninstall"),
    el(
      "p",
      "muted",
      "Normal use does not need a terminal. Double-click Install Grok Edge MCP Bridge once. To remove it later, double-click Uninstall Grok Edge MCP Bridge.",
    ),
  );

  root.replaceChildren(header, status, tokenCard, form, cursorCard, borderCard, install);
}

if (root) {
  void snapshot().then(render);
}
