# Edge Add-ons submission checklist

Do not submit from this repository until the items below are done. This is a packaging checklist only.

## Before you upload

1. Build a clean tree with `yarn install --immutable && yarn build`.
2. Confirm `dist/grok-edge-mcp-bridge-extension-0.2.0.zip` contains `manifest.json` at the zip root, plus `background.js`, `popup.html`, `sidepanel.html`, `options.html`, `content.js`, `ui.css`, and `icons/`.
3. Load that zip unpacked in Edge and verify:
   - The popup shows bridge status, MCP URL, attached tabs, and restricted-page explanations.
   - Settings open from the popup.
   - Native messaging pairs without pasting a token after the one-time installer has been run.
4. Keep `nativeMessaging` in the manifest. The store listing must explain that a local helper is required.
5. Host permissions include `<all_urls>` because attached tabs can be any site the user opts in. The privacy text must say unattached tabs are never read.
6. No remote code, analytics, or cloud relay.

## Store listing

- Name: Grok Edge MCP Bridge
- Short description: Attach selected Edge tabs to a local MCP bridge.
- Category: Productivity
- Screenshots of the popup, side panel, and settings page
- Privacy policy URL pointing at this repository's security model
- Support URL: the GitHub repository

The full listing text, permission justifications, and submission steps are in `docs/store/`.

## Native host after publication

The Microsoft Edge Add-ons store assigns the published extension ID. After the first store listing exists:

1. Put that ID in `product.json` and `EDGE_ADDONS_EXTENSION_ID`.
2. Keep the pinned unpacked ID `odhocdnphhjhngkogcpdaengbfhgcemk` for developer loads.
3. Rebuild and re-run the installer so the native messaging allowlist includes the store ID.

## What this checklist does not do

It does not create a Partner Center account, upload a package, or publish the extension.
