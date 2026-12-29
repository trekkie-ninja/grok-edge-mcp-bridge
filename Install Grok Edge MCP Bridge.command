#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
if [ -x "$ROOT/dist/release/install.sh" ]; then
  exec sh "$ROOT/dist/release/install.sh"
fi
exec node "$ROOT/packages/bridge/dist/cli.js" install --from "$ROOT"
