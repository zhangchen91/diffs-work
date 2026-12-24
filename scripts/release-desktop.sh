#!/usr/bin/env bash
# Publish the desktop client as a GitHub release, and point the site at it.
#
# Two things this cannot do on its own, both recorded here rather than in a
# message: `gh auth login` needs a browser (or `gh auth login --with-token` with
# a PAT that has `repo`), and the DMG must have been built by
# `apps/desktop/build.sh` + `cargo tauri build --bundles dmg`.
#
# Usage:
#   scripts/release-desktop.sh            # creates the release for the current version
#   scripts/release-desktop.sh --dry-run  # prints what it would do
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

APP="apps/desktop/src-tauri/tauri.conf.json"
VERSION="$(node -e "console.log(require('./$APP').version)")"
TAG="desktop-v${VERSION}"
DMG="apps/desktop/src-tauri/target/release/bundle/dmg/diffs.work_${VERSION}_aarch64.dmg"
REPO="zhangchen91/diffs-work"
ASSET="diffs.work-${VERSION}-arm64.dmg"
RAW="https://github.com/${REPO}/releases/download/${TAG}/${ASSET}"

DRY=0
[ "${1:-}" = "--dry-run" ] && DRY=1

say() { printf '\033[36m[release]\033[0m %s\n' "$*"; }
die() { printf '\033[31m[release]\033[0m %s\n' "$*" >&2; exit 1; }

say "version $VERSION, tag $TAG"

[ -f "$DMG" ] || die "no disk image at $DMG — run: (cd apps/desktop && ./build.sh) && cd apps/desktop/src-tauri && cargo tauri build --bundles dmg"

if [ "$DRY" = 0 ]; then
  gh auth status >/dev/null 2>&1 || die "gh is not logged in — run: gh auth login   (or: gh auth login --with-token < token.txt)"
  # A release is immutable once published; recreating one that already exists is
  # the only way to replace its asset, so it is done deliberately here.
  if gh release view "$TAG" --repo "$REPO" >/dev/null 2>&1; then
    say "release $TAG exists — deleting so the asset can be replaced"
    gh release delete "$TAG" --repo "$REPO" --yes
  fi
  say "creating release"
  gh release create "$TAG" "$DMG#$ASSET" \
    --repo "$REPO" \
    --title "diffs.work desktop ${VERSION}" \
    --notes "The macOS desktop client. Semantic diffs, block-level staging, a discard you can undo, commit graph, file tree, grep, terminal, blame, Git Flow — and Word, Excel, PowerPoint and PDF documents, which no other diff client reads.

Apple silicon, macOS 14+. The build is unsigned: right-click → Open on first launch.

\`curl -sIL $RAW | head -1\` should answer 200."
fi

if [ "$DRY" = 1 ]; then
  say "dry run: would point the site and docs at $RAW"
else
say "pointing the site and docs at the release asset"
python3 - "$RAW" <<'PY'
import re, sys
url = sys.argv[1]
files = [
    "apps/website/src/pages/download.tsx",
    "apps/docs/src/content/docs/getting-started/desktop.mdx",
    "apps/docs/src/content/docs/en/getting-started/desktop.mdx",
]
pat = re.compile(r'https://github\.com/zhangchen91/diffs-work/(?:raw/main/downloads/[^\s)"\]]+|releases/download/[^\s)"\]]+)')
for f in files:
    s = open(f).read()
    n = len(pat.findall(s))
    open(f, "w").write(pat.sub(url, s))
    print(f"  {f}: {n} link(s)")
PY
fi

if [ "$DRY" = 1 ]; then
  say "dry run: no release created"
else
  say "verifying"
  code=$(curl -sIL -o /dev/null -w '%{http_code}' --max-time 60 "$RAW")
  say "$RAW -> $code"
  [ "$code" = "200" ] || die "asset is not reachable yet (CDN can take a minute)"
fi

say "done — rebuild the site: pnpm --filter @diffs/website build && pnpm --filter @diffs/docs build"
