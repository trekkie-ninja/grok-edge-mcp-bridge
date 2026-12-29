#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
if [ -x "$ROOT/dist/release/uninstall.sh" ]; then
  exec sh "$ROOT/dist/release/uninstall.sh"
fi
exec node "$ROOT/packages/bridge/dist/cli.js" uninstall
