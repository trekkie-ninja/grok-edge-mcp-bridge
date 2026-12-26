<p align="center">
  <img src="assets/grok-icon.svg" alt="Grok" width="72" height="72" />
</p>

# grok-edge-mcp-bridge

Open-source Microsoft Edge (Chromium) Manifest V3 extension paired with a local Streamable HTTP MCP bridge. AI assistants can observe or drive **only the tabs you explicitly attach**, inside your real signed-in Edge profile.

This project is a local desktop bridge. It does not use a cloud relay, telemetry, or third-party network services.

## Architecture

```
MCP client  --Streamable HTTP + bearer token-->  local bridge  --localhost WebSocket + bearer token-->  Edge MV3 extension
                                                      |                                                      |
                                                      +-- audit log                                          +-- attached tabs only
```

- **Extension ↔ bridge:** WebSocket on `127.0.0.1` only. A per-install cryptographically random token is generated on first run and stored with restrictive file permissions. Pair the token in the extension popup or side panel.
- **MCP client ↔ bridge:** Streamable HTTP at `/mcp`, following the current MCP transport (protocol revision 2026-07-28, with dual-era support for 2025 `initialize` clients). The endpoint is protected with a second per-install bearer token.
- **Bind address:** the MCP server auto-detects a Tailscale IPv4 address in `100.64.0.0/10`. If Tailscale is unavailable it binds `127.0.0.1`. Wildcard binds (`0.0.0.0`) are rejected.

## Security model

1. **Per-tab opt-in.** Unattached tabs, including their URLs, titles, DOM, and screenshots, are invisible to the bridge and MCP clients.
2. **Visible attachment.** Attached tabs get a toolbar badge (`ON`), an optional page indicator, and an optional animated Grok Bot cursor while a tool is reading or driving the tab. **Detach** and **Detach all (kill switch)** are one click away.
3. **Read-only.** Global toggle plus per-tab override. Mutating tools (`click`, `type_text`, `select_option`, `press_key`, `navigate_tab`) are rejected on both the bridge and the extension. Observation tools remain available, including `scroll` and `wait_for`.
4. **No-submit.** When interaction is enabled, form submissions and clicks on submit controls are blocked unless you disable the guard for that tab.
5. **Local audit log.** Every MCP tool call is recorded with timestamp, tool, tab ID/origin, and allow/block reason. Recent activity is pushed to the extension UI. The full log lives in the config directory as `audit.log`.

Defaults on first run: **read-only on**, **no-submit on**.

## Quickstart

Requirements: Node.js 20+, Yarn 4 (via Corepack), Microsoft Edge, and optionally Tailscale.

```bash
git clone https://github.com/trekkie-ninja/grok-edge-mcp-bridge.git
cd grok-edge-mcp-bridge
corepack enable
yarn install
yarn build
```

If `yarn` is not on your PATH, run `corepack enable` once. The repo pins Yarn 4.19.0 in `package.json`.

Start the bridge:

```bash
node packages/bridge/dist/cli.js start
```

Print pairing tokens:

```bash
node packages/bridge/dist/cli.js token
```

Load the extension:

1. Open `edge://extensions`.
2. Enable **Developer mode**.
3. Choose **Load unpacked**.
4. Select `packages/extension/dist`.
5. Open the extension popup, paste the **extension token**, and connect.
6. Attach the tabs you want an assistant to use.

### Platform notes

| OS | Config directory | Edge extensions page |
| --- | --- | --- |
| Windows | `%APPDATA%\grok-edge-mcp-bridge\` | `edge://extensions` |
| Ubuntu / Linux | `~/.config/grok-edge-mcp-bridge/` (or `$XDG_CONFIG_HOME`) | `edge://extensions` |
| macOS | `~/Library/Application Support/grok-edge-mcp-bridge/` | `edge://extensions` |

Override the config directory with `GROK_EDGE_MCP_HOME`.

On Ubuntu, install Edge from Microsoft's Linux packages, then load the unpacked folder the same way.

## Tailscale and MCP client config

By default `start` binds MCP to the local Tailscale IPv4 address when one exists:

```bash
node packages/bridge/dist/cli.js start
# MCP: http://100.x.y.z:17374/mcp (tailscale)
```

Force a specific address:

```bash
node packages/bridge/dist/cli.js start --host 100.x.y.z
node packages/bridge/dist/cli.js start --no-tailscale
```

Example MCP client entry:

```json
{
  "mcpServers": {
    "grok-edge": {
      "url": "http://100.x.y.z:17374/mcp",
      "headers": {
        "Authorization": "Bearer <mcp token>"
      }
    }
  }
}
```

### HTTPS over MagicDNS with `tailscale serve`

Keep the bridge on localhost and publish it on your tailnet:

```bash
node packages/bridge/dist/cli.js start --no-tailscale
tailscale serve --bg --https=443 http://127.0.0.1:17374
```

Then point the MCP client at `https://<machine>.<tailnet>.ts.net/mcp` and send the same MCP bearer token. Restrict MagicDNS access with Tailscale ACLs so only your devices can reach the node.

## MCP tools

All tools except `list_attached_tabs` require a `tabId` for an attached tab.

| Tool | Mode | Purpose |
| --- | --- | --- |
| `list_attached_tabs` | read | List attached tabs only |
| `get_tab_info` | read | Title, URL, origin, guardrails |
| `focus_tab` | read | Focus an attached tab |
| `screenshot_tab` | read | PNG screenshot |
| `get_page_snapshot` | read | Interactive element tree with stable refs |
| `get_page_text` | read | Visible text |
| `get_console_errors` | read | Collected console errors |
| `scroll` | read | Scroll the page or an element |
| `wait_for` | read | Wait for text, selector, or ref |
| `navigate_tab` | mutate | Navigate the tab |
| `click` | mutate | Click by ref or selector |
| `type_text` | mutate | Type into an input |
| `select_option` | mutate | Choose a `<select>` value |
| `press_key` | mutate | Press a key |

## Optional background services

These are optional. Running `node packages/bridge/dist/cli.js start` in a terminal is enough for interactive use.

### Ubuntu (systemd user service)

`~/.config/systemd/user/grok-edge-mcp-bridge.service`:

```ini
[Unit]
Description=Grok Edge MCP Bridge
After=network.target

[Service]
WorkingDirectory=%h/src/grok-edge-mcp-bridge
ExecStart=/usr/bin/node packages/bridge/dist/cli.js start
Restart=on-failure

[Install]
WantedBy=default.target
```

```bash
systemctl --user daemon-reload
systemctl --user enable --now grok-edge-mcp-bridge.service
```

### macOS (launchd)

`~/Library/LaunchAgents/ninja.trekkie.grok-edge-mcp-bridge.plist` should run `node` with the absolute path to `packages/bridge/dist/cli.js start`. Load it with `launchctl load`.

### Windows (Task Scheduler)

Create a task that runs at logon:

```powershell
schtasks /Create /TN "GrokEdgeMcpBridge" /SC ONLOGON /TR "node C:\src\grok-edge-mcp-bridge\packages\bridge\dist\cli.js start"
```

## Development

```bash
yarn lint
yarn typecheck
yarn build
yarn test
```

CI runs the same commands on Ubuntu, macOS, and Windows.

## License

MIT. See [LICENSE](LICENSE).
