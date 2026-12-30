# Security Policy

## Supported versions

Security fixes are applied to the latest `0.2.x` release line.

## Security model

`grok-edge-mcp-bridge` is a **local** control plane for a real Microsoft Edge profile. Treat the pairing tokens like passwords.

- The extension WebSocket listens on `127.0.0.1` only.
- The MCP Streamable HTTP endpoint binds to localhost by default. A Tailscale `100.64.0.0/10` address is used only after the user opts in. Wildcard binds such as `0.0.0.0` are rejected.
- Both channels require per-install bearer tokens generated with a CSPRNG on first run.
- Config files are written with restrictive permissions (`0600` / `0700` on Unix).
- The Edge native messaging host accepts messages only from the pinned extension ID and is the normal pairing path, so tokens do not need to be copied through a terminal.
- A user autostart service keeps the bridge running after login; it still binds MCP only to localhost or a Tailscale address.
- Only tabs the user attaches in the extension are visible to MCP clients.
- Read-only and no-submit guardrails are enforced in the bridge **and** the extension.
- The project makes no telemetry or cloud-relay calls.

## Reporting a vulnerability

Please report security issues privately through GitHub Private Vulnerability Reporting:

https://github.com/trekkie-ninja/grok-edge-mcp-bridge/security/advisories/new

Include:

- A description of the issue and impact
- Steps to reproduce
- Affected version or commit

Do not open a public issue for an unpatched vulnerability.

We aim to acknowledge a report within 3 business days and to share a remediation plan or status update within 14 days, depending on severity and complexity.

## Operator checklist

- Keep the MCP token off shared machines and chat logs.
- Leave the default localhost bind in place unless a remote client needs Tailscale, and then restrict that address with Tailscale ACLs.
- Leave read-only enabled unless you intend an assistant to click or type.
- Use **Detach all** when a session is finished.
- Review `audit.log` in the config directory after sensitive browsing.
