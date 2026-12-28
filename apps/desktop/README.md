# diffs.work desktop

A native macOS shell around the same viewer `diffs local` serves.

The viewer is not re-implemented here: the app starts the local server on a free
port and points a `WKWebView` at it, so the desktop window and the browser tab
render from one build of `apps/local/out`. That keeps a single renderer for the
diffs (nothing to drift), and the app stays small — no Electron, no second copy
of Chromium.

```sh
pnpm build:desktop     # builds apps/local/out, then the app, into dist/
open dist/diffs.work.app
```

Requires macOS 14+ and Xcode's command line tools (`swiftc`). The server binary
is `apps/cli/lib/bin.js`, run with the Node that the app finds on `PATH`
(`DIFFS_NODE` overrides it).
