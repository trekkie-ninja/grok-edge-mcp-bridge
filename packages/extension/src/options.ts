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
    ["auto", "Auto (Tailscale if present)"],
    ["localhost", "Localhost only"],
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

  const install = el("section", "card");
  install.append(
    el("h2", "", "Install and uninstall"),
    el(
      "p",
      "muted",
      "Normal use does not need a terminal. Double-click Install Grok Edge MCP Bridge once. To remove it later, double-click Uninstall Grok Edge MCP Bridge.",
    ),
  );

  root.replaceChildren(header, status, tokenCard, form, install);
}

if (root) {
  void snapshot().then(render);
}
