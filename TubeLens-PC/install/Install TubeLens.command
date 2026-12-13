#!/bin/sh
# SPDX-License-Identifier: GPL-3.0-only
set -eu
base=$(CDPATH='' cd -- "$(dirname -- "$0")" && pwd)
unset NODE_OPTIONS NODE_PATH
if ! "$base/runtime/node" "$base/install/installer.mjs"; then
  /usr/bin/osascript -e 'display alert "TubeLens Setup" message "Check that the package matches your Mac (Apple silicon or Intel), and that it has been fully extracted. See the README for requirements."'
  exit 1
fi
