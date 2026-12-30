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
                                                      ^
                                                      |
                                         user autostart service + Edge native messaging host
```

- **Always-on bridge.** After the one-time installer runs, a user service starts the bridge at login and restarts it after a crash. The Edge extension also talks to a native messaging host, which starts the bridge if it is down and pairs automatically.
- **Extension ↔ bridge:** WebSocket on `127.0.0.1` only. A per-install cryptographically random token is generated on first run and stored with restrictive file permissions.
- **MCP client ↔ bridge:** Streamable HTTP at `/mcp`, following the current MCP transport (protocol revision 2026-07-28, with dual-era support for 2025 `initialize` clients). The endpoint is protected with a second per-install bearer token. Remote clients should set `GROK_EDGE_MCP_TOKEN`.
- **Bind address:** the MCP server auto-detects a Tailscale IPv4 address in `100.64.0.0/10`. If Tailscale is unavailable it binds `127.0.0.1`. Wildcard binds (`0.0.0.0`) are rejected. If Tailscale appears after boot, the bridge rebinds on its own.

## Why this stays up without a terminal

A native messaging host alone would stop when Edge exits, so a remote assistant on Tailscale would get no answer after you closed the browser. A user service alone would stay up, but the extension could not pair or recover without a terminal. The installer registers both:

1. **User autostart service** (`systemd --user` on Ubuntu, LaunchAgent on macOS, Task Scheduler at logon on Windows). This is what survives reboot, Edge restart, and process crashes.
2. **Native messaging host.** When you open the extension, it asks the host to start the bridge if needed and copies the pairing tokens. You do not paste tokens in normal use.

## Security model

1. **Per-tab opt-in.** Unattached tabs, including their URLs, titles, DOM, and screenshots, are invisible to the bridge and MCP clients.
2. **Visible attachment.** Attached tabs get a toolbar badge (`ON`), an optional page indicator, an optional thin viewport border, and an optional animated Grok Bot cursor while a tool is reading or driving the tab. Settings include cursor size and style presets, with a live preview. The border pulses while the assistant is working and stays subtle while the tab is only attached. **Detach** and **Detach all (kill switch)** are one click away.
3. **Read-only.** Global toggle plus per-tab override. Mutating tools (`click`, `type_text`, `select_option`, `press_key`, `navigate_tab`) are rejected on both the bridge and the extension. Observation tools remain available, including `scroll` and `wait_for`.
4. **No-submit.** When interaction is enabled, form submissions and clicks on submit controls are blocked unless you disable the guard for that tab.
5. **Local audit log.** Every MCP tool call is recorded with timestamp, tool, tab ID/origin, and allow/block reason. Recent activity is pushed to the extension UI. The full log lives in the config directory as `audit.log`.
6. **Tokens.** The bridge requires a bearer token on both the extension WebSocket and the MCP HTTP endpoint. The MCP token is shown on the extension settings page so you can copy it into the remote client once.

Defaults on first run: **read-only on**, **no-submit on**.

## One-time install

Requirements: Node.js 20+, Microsoft Edge, and optionally Tailscale. After this install, normal use does not need a terminal.

### Ubuntu / Linux

1. Build once if you are working from a git checkout: `yarn install && yarn build`.
2. Double-click **Install Grok Edge MCP Bridge**.
3. Open `edge://extensions`, enable **Developer mode**, choose **Load unpacked**, and select either `packages/extension/dist` or the installed `extension` folder shown by the installer.
4. Pin the extension and open the popup. It should say **Bridge connected** and show the MCP URL.

If the desktop launcher is blocked, the single copy-paste fallback is:

```bash
node packages/bridge/dist/cli.js install
```

To remove the bridge later, double-click **Uninstall Grok Edge MCP Bridge**.

### macOS

Double-click **Install Grok Edge MCP Bridge.command**, then load the unpacked extension the same way. Uninstall with **Uninstall Grok Edge MCP Bridge.command**.

### Windows

Double-click **Install Grok Edge MCP Bridge.bat**, then load the unpacked extension. Uninstall with **Uninstall Grok Edge MCP Bridge.bat**. Windows native messaging prefers `native-host.exe` when that file is present; the logon task still starts the bridge even if native messaging is unavailable, and the popup keeps a manual pairing fallback.

### After install

- Reboot, log in, and confirm the popup still connects with no terminal open.
- Restart Edge and confirm the popup reconnects.
- Copy the MCP URL from the popup and the MCP token from **Settings**.
- Point the remote client at that URL with `Authorization: Bearer <mcp token>` or `GROK_EDGE_MCP_TOKEN`.

Reload the unpacked extension after pulling updates, then refresh attached tabs.

## Platform notes

| OS | Config directory | Installed app files | Edge extensions page |
| --- | --- | --- | --- |
| Windows | `%APPDATA%\grok-edge-mcp-bridge\` | `%LOCALAPPDATA%\grok-edge-mcp-bridge\` | `edge://extensions` |
| Ubuntu / Linux | `~/.config/grok-edge-mcp-bridge/` (or `$XDG_CONFIG_HOME`) | `~/.local/share/grok-edge-mcp-bridge/` | `edge://extensions` |
| macOS | `~/Library/Application Support/grok-edge-mcp-bridge/` | `~/Library/Application Support/grok-edge-mcp-bridge/app/` | `edge://extensions` |

Override the config directory with `GROK_EDGE_MCP_HOME`. Override the install directory with `GROK_EDGE_MCP_INSTALL`.

On Ubuntu, install Edge from Microsoft's Linux packages, then load the unpacked folder the same way.

## Tailscale and MCP client config

The popup shows the live MCP URL. Typical values:

- Tailscale present: `http://100.x.y.z:17374/mcp`
- Tailscale absent: `http://127.0.0.1:17374/mcp`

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

Change the port or bind address on the extension settings page. The bridge restarts itself after you save.

### HTTPS over MagicDNS with `tailscale serve`

Keep the bridge on localhost from Settings (**Localhost only**), then publish it on your tailnet with `tailscale serve`. Restrict MagicDNS access with Tailscale ACLs so only your devices can reach the node.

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

Browser pages such as `edge://` and `chrome://` cannot be attached. The popup disables **Attach** on those tabs and says Edge doesn't allow extensions to control that page.

## Packaging

`yarn build` writes:

- unpacked extension: `packages/extension/dist`
- store/sideload zip: `dist/grok-edge-mcp-bridge-extension-0.2.0.zip`
- installable release folder: `dist/release`

See [docs/EDGE_ADDONS.md](docs/EDGE_ADDONS.md) for the store-submission checklist. This repository does not submit the extension.

The unpacked extension ID is pinned to `odhocdnphhjhngkogcpdaengbfhgcemk` so the native messaging host can allow it.

## Development

```bash
yarn lint
yarn typecheck
yarn build
yarn test
```

CI runs the same commands on Ubuntu, macOS, and Windows.

The old foreground command `node packages/bridge/dist/cli.js start` still works for debugging. It is not required for normal use.

## Releases

Releases are automated with [`googleapis/release-please-action`](https://github.com/googleapis/release-please-action). After Conventional Commits land on `main`, the workflow opens or updates a release PR that bumps:

- the root and workspace `package.json` versions
- `packages/extension/src/manifest.json`
- `PRODUCT_VERSION` in `packages/shared/src/constants.ts`

Merging that release PR tags the version and publishes a GitHub Release. The same workflow then runs `yarn build` and attaches `dist/grok-edge-mcp-bridge-extension-<version>.zip`.

Enable **Allow GitHub Actions to create and approve pull requests** in the repository or organization Actions settings so the workflow can open the release PR.

Release PRs created with the default `GITHUB_TOKEN` do not trigger CI. To make those PRs run CI, store a GitHub App ID and private key in the optional repository secrets `RELEASE_APP_ID` and `RELEASE_APP_PRIVATE_KEY`. When both secrets exist, the workflow mints an installation token and uses it for release-please. If either secret is missing, it falls back to `GITHUB_TOKEN`.

## License

MIT. See [LICENSE](LICENSE).
