#!/usr/bin/env bash
# Release @diffs/dsh-plugin + push the 2-commit baseline + open the GitHub Release page.
# Run this AFTER `npm login` (the stored token is expired). All three steps are
# gated on auth so a stale token fails loudly instead of half-publishing.
set -euo pipefail

cd "$(dirname "$0")/.."

echo "==> checking npm auth"
if ! npm whoami >/dev/null 2>&1; then
  echo "npm auth failed (token expired). Run 'npm login' first, then re-run this script." >&2
  exit 1
fi
echo "    npm: $(npm whoami)"

echo "==> building + verifying the plugin"
node scripts/build-dsh-plugin.mjs >/dev/null
(cd plugins/dsh && npm pack --dry-run >/dev/null 2>&1)

echo "==> publishing to npm"
(cd plugins/dsh && npm publish)

echo "==> pushing 2 commits + tag v0.2.0 to GitHub"
git push github main --force --tags

echo "==> done. Create the Release here (body: docs/RELEASE.md):"
echo "    https://github.com/zhangchen91/diffs-work/releases/new?tag=v0.2.0"
