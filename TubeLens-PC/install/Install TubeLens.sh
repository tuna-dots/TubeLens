#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
set -eu
base=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
unset NODE_OPTIONS NODE_PATH
if ! "$base/runtime/node" "$base/install/installer.mjs"; then
  if command -v notify-send >/dev/null 2>&1; then
    notify-send 'TubeLens Setup' 'Check the package architecture and desktop requirements in README.md.'
  fi
  exit 1
fi
