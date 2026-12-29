# Edge Add-ons submission

1. Confirm the public name, publisher, and privacy policy URL. The current name is a placeholder.
2. Build with `yarn install --immutable && yarn build`.
3. Upload `dist/grok-edge-mcp-bridge-extension-<version>.zip`.
4. Paste the short and long descriptions from `docs/store/LISTING.md`.
5. Paste permission justifications from `docs/store/PERMISSIONS.md`.
6. Complete the data-usage form from `docs/store/DATA_USAGE.md`.
7. Upload screenshots from `docs/store/assets/` at 1280x800. Replace the draft images with live Edge captures of the popup, side panel, and Settings page before submitting.
8. Upload the 300x300 icon and promo images from `docs/store/assets/`.
9. Set the privacy policy URL to the GitHub Pages `privacy.html` page after Pages is enabled.
10. After Microsoft assigns the store extension ID, put it in `product.json` and `EDGE_ADDONS_EXTENSION_ID`, rebuild, and re-run the bridge installer so native messaging allows the store ID.
11. Keep the unpacked ID `odhocdnphhjhngkogcpdaengbfhgcemk` for developer loads.
