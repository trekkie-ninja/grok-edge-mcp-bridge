# Store listing

Placeholder product name: **Grok Edge MCP Bridge**. Change `product.json` and the matching constants before a public store submission if the final name is different.

## Short description

Attach selected Edge tabs to a local MCP bridge. The assistant can see only the tabs you opt in.

## Long description

Grok Edge MCP Bridge lets an AI assistant work with Microsoft Edge tabs that you explicitly attach. Unattached tabs stay private, including their titles, addresses, and page content.

The extension talks to a local bridge on your computer. The bridge does not use a cloud relay or telemetry. By default the MCP endpoint listens only on localhost. Tailscale or another bind address is an opt-in setting.

You stay in control:

- Attach or detach tabs from the popup or side panel.
- Read-only and no-submit protections are on by default.
- A visible badge, border, and optional cursor show when a tab is attached or being driven.
- Detach all is a kill switch.

A one-time local installer is required so the bridge can start without a terminal. The extension uses native messaging only to start that local helper and pair with it.

## Single purpose

The extension's single purpose is to let the user attach selected browser tabs to a local MCP bridge so an assistant can observe or control only those tabs.

## Category

Productivity
