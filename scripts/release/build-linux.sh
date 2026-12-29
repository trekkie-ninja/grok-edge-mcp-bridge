#!/usr/bin/env bash
set -euo pipefail
ROOT=$(CDPATH= cd -- "$(dirname "$0")/../.." && pwd)
VERSION=$(node -p "require('$ROOT/package.json').version")
NAME="grok-edge-mcp-bridge"
OUT="$ROOT/dist/release-artifacts"
STAGE="$ROOT/dist/linux-stage"
rm -rf "$STAGE" "$OUT"
mkdir -p "$OUT" "$STAGE/opt/$NAME" "$STAGE/usr/share/applications" "$STAGE/DEBIAN"

cp -a "$ROOT/dist/release/." "$STAGE/opt/$NAME/"
cat > "$STAGE/DEBIAN/control" <<EOF
Package: $NAME
Version: $VERSION
Section: net
Priority: optional
Architecture: all
Depends: nodejs (>= 20)
Maintainer: trekkie.ninja
Description: Local MCP bridge for the Grok Edge MCP Bridge extension
 Installs the bridge files under /opt/$NAME. Each user still runs the installer once
 so the user service and native messaging host are registered for that account.
EOF

cat > "$STAGE/usr/share/applications/grok-edge-mcp-bridge-install.desktop" <<EOF
[Desktop Entry]
Type=Application
Name=Install Grok Edge MCP Bridge
Comment=Install the local bridge for the current user
Exec=sh /opt/$NAME/install.sh
Terminal=true
Categories=Network;
EOF

dpkg-deb --build "$STAGE" "$OUT/${NAME}_${VERSION}_all.deb"
tar -C "$ROOT/dist" -czf "$OUT/${NAME}-${VERSION}-linux.tar.gz" release
echo "Wrote Linux release artifacts to $OUT"
