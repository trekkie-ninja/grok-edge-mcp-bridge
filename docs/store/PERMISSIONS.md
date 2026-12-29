# Permission justifications

## tabs

The popup and side panel list the user's open tabs so the user can attach or detach them. The extension does not expose unattached tab URLs or titles to the MCP bridge.

## scripting

After the user attaches a tab, the extension injects helper scripts into that tab to read page text, inspect interactive elements, and perform user-approved actions such as click or type. Restricted pages are rejected.

## storage

Stores local extension settings: attached tab IDs, guardrail choices, cursor preferences, and the localhost pairing token received from the native host.

## alarms

Wakes the service worker so the extension can reconnect to the local bridge after Edge suspends it.

## sidePanel

Shows the same attach, detach, and status controls in the Edge side panel.

## nativeMessaging

Talks to the local native messaging host installed on the user's computer. The host starts the local bridge if needed and returns the localhost pairing details. It does not contact a remote server.

## Host permission: http://127.0.0.1/* and http://localhost/*

The extension opens a WebSocket to the local bridge on localhost only.

## Host permission: &lt;all_urls&gt;

An attached tab can be any site the user chooses. The extension needs permission to run its helper scripts on that attached page. It does not read a page unless the user attached that tab.
