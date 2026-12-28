#!/usr/bin/env bash
# Build diffs.work.app.
#
# Tauri only embeds the front end when `frontendDist` is inside the crate
# directory: a path that leaves it (`../ui/dist`) is accepted and then silently
# skipped, and the bundle ships with no HTML — a blank window that reports
# nothing. So the viewer build is staged into `src-tauri/dist` first, and the
# config points there.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT"

pnpm --filter @diffs/desktop-ui build
rm -rf apps/desktop/src-tauri/dist
cp -R apps/desktop/ui/dist apps/desktop/src-tauri/dist

cd apps/desktop/src-tauri
cargo tauri build --bundles app
