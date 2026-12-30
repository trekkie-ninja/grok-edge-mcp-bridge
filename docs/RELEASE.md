# Release and signing

Releases are built when a tag matching `v*` is pushed. The version in `package.json`, the workspace packages, and the extension manifest must match the tag without the `v` prefix.

## Artifacts

- Store zip: `grok-edge-mcp-bridge-extension-<version>.zip`
- Linux: `.deb` and `.tar.gz`
- macOS: `.pkg` and `.tar.gz`
- Windows: installer `.exe` when NSIS is available, plus a `.zip`

## macOS secrets

Add these repository secrets only when you want a signed and notarized package:

| Secret | What to put there |
| --- | --- |
| `MACOS_CERTIFICATE_P12` | Base64 of the Developer ID Installer `.p12` export |
| `MACOS_CERTIFICATE_PASSWORD` | Password for that `.p12` |
| `MACOS_SIGN_IDENTITY` | Exact identity, for example `Developer ID Installer: Your Name (TEAMID)` |
| `APPLE_ID` | Apple ID email used for notarization |
| `APPLE_TEAM_ID` | Apple Developer team ID |
| `APPLE_APP_SPECIFIC_PASSWORD` | App-specific password for that Apple ID |

If the certificate secrets are absent, the workflow publishes an unsigned package and does not fail. If the certificate is present but the notarization secrets are absent, the package is signed and notarization is skipped.

Create the `.p12` from the Developer ID Installer certificate in Keychain Access, then base64-encode it before saving the secret.

## Windows secrets

Windows builds are unsigned unless both secrets exist:

| Secret | What to put there |
| --- | --- |
| `WINDOWS_CERTIFICATE_PFX` | Base64 of the code-signing `.pfx` |
| `WINDOWS_CERTIFICATE_PASSWORD` | Password for that `.pfx` |

## Store IDs

Edit `product.json` and the matching constants in `packages/shared/src/constants.ts`:

- `edgeAddonsExtensionId` / `EDGE_ADDONS_EXTENSION_ID`
- `chromeWebStoreExtensionId` / `CHROME_WEB_STORE_EXTENSION_ID`

You can also set `GROK_EDGE_ADDONS_ID` or `GROK_CHROME_STORE_ID` before running the installer. Re-run the installer after changing IDs.
