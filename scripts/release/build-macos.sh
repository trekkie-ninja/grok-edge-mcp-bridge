#!/usr/bin/env bash
set -euo pipefail
ROOT=$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)
VERSION=$(node -p "require('$ROOT/package.json').version")
NAME="grok-edge-mcp-bridge"
OUT="$ROOT/dist/release-artifacts"
PAYLOAD="$ROOT/dist/macos-payload"
rm -rf "$PAYLOAD"
mkdir -p "$OUT" "$PAYLOAD/usr/local/$NAME"
cp -a "$ROOT/dist/release/." "$PAYLOAD/usr/local/$NAME/"

UNSIGNED="$OUT/${NAME}-${VERSION}-macos-unsigned.pkg"
pkgbuild \
  --root "$PAYLOAD" \
  --identifier "ninja.trekkie.grok-edge-mcp-bridge" \
  --version "$VERSION" \
  --install-location "/" \
  "$UNSIGNED"

FINAL="$OUT/${NAME}-${VERSION}-macos.pkg"
if [[ -n "${MACOS_CERTIFICATE_P12:-}" && -n "${MACOS_CERTIFICATE_PASSWORD:-}" && -n "${MACOS_SIGN_IDENTITY:-}" ]]; then
  CERT_PATH="$ROOT/dist/macos-cert.p12"
  echo "$MACOS_CERTIFICATE_P12" | base64 --decode > "$CERT_PATH"
  KEYCHAIN="$ROOT/dist/release.keychain-db"
  KEYCHAIN_PASSWORD=$(openssl rand -hex 16)
  security create-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
  security set-keychain-settings -lut 21600 "$KEYCHAIN"
  security unlock-keychain -p "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
  security import "$CERT_PATH" -k "$KEYCHAIN" -P "$MACOS_CERTIFICATE_PASSWORD" -T /usr/bin/productsign -T /usr/bin/codesign
  security set-key-partition-list -S apple-tool:,apple:,codesign: -s -k "$KEYCHAIN_PASSWORD" "$KEYCHAIN"
  security list-keychains -d user -s "$KEYCHAIN" login.keychain
  productsign --sign "$MACOS_SIGN_IDENTITY" --keychain "$KEYCHAIN" "$UNSIGNED" "$FINAL"
  if [[ -n "${APPLE_ID:-}" && -n "${APPLE_TEAM_ID:-}" && -n "${APPLE_APP_SPECIFIC_PASSWORD:-}" ]]; then
    xcrun notarytool submit "$FINAL" \
      --apple-id "$APPLE_ID" \
      --team-id "$APPLE_TEAM_ID" \
      --password "$APPLE_APP_SPECIFIC_PASSWORD" \
      --wait
    xcrun stapler staple "$FINAL"
  else
    echo "Signed the macOS package, but notarization secrets are absent. Skipping notarization."
  fi
  rm -f "$CERT_PATH"
else
  echo "macOS signing secrets are absent. Publishing the unsigned package."
  cp "$UNSIGNED" "$FINAL"
fi

tar -C "$ROOT/dist" -czf "$OUT/${NAME}-${VERSION}-macos.tar.gz" release
echo "Wrote macOS release artifacts to $OUT"
