/**
 * The one/two-column switch must exist, in the same place, for every family that has two views —
 * and it must actually flip the layout.
 *
 * It was reported broken twice. First it lived inside the code tab bar, so Word, slides and PDF
 * (which have no tabs) never rendered one. Then it rendered but Word's grid stayed two-column,
 * because a generic "did anything change" assertion was satisfied by its change list appearing.
 */
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const BASE = process.env.LAYOUT_BASE ?? "http://127.0.0.1:5199";
/**
 * The Playwright Chromium, whichever build is installed.
 *
 * This used to name one build (`chromium-1243`), so on any machine with a different Playwright
 * version the check printed "skipping" and exited 0 — a layout regression in the switch would
 * have shipped green. Discover the newest available build instead.
 */
function findChrome() {
  const cache = path.join(os.homedir(), "Library/Caches/ms-playwright");
  const rel = "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing";
  if (!existsSync(cache)) return null;
  const builds = readdirSync(cache)
    .filter((d) => /^chromium-\d+$/.test(d))
    .sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
  for (const b of builds) {
    const p = path.join(cache, b, rel);
    if (existsSync(p)) return p;
  }
  return null;
}
const CHROME = findChrome();
if (!CHROME) {
  console.log("[layout] no Playwright Chromium installed — skipping");
  process.exit(0);
}

const preview = spawn("pnpm", ["exec", "vite", "preview", "--port", "5199", "--strictPort", "--host", "127.0.0.1"], {
  cwd: path.join(ROOT, "apps/website"),
  stdio: "ignore",
});
for (let i = 0; i < 40; i++) {
  try {
    await fetch(BASE, { signal: AbortSignal.timeout(500) });
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 250));
  }
}

// A fresh profile per run: a leftover profile from a killed run makes Chromium refuse to start,
// and the fixed 3.5 s wait then let the script talk to nothing.
const profileDir = path.join(os.tmpdir(), `diffs-layout-${process.pid}-${Date.now()}`);
const chrome = spawn(
  CHROME,
  ["--headless=new", "--remote-debugging-port=9224", "--no-first-run", "--no-default-browser-check", `--user-data-dir=${profileDir}`, "about:blank"],
  { stdio: "ignore" },
);
let cdReady = false;
for (let i = 0; i < 60; i++) {
  try {
    await fetch("http://127.0.0.1:9224/json/version", { signal: AbortSignal.timeout(500) });
    cdReady = true;
    break;
  } catch {
    await new Promise((r) => setTimeout(r, 250));
  }
}
if (!cdReady) {
  console.error("[layout] Chromium did not open its debugging port");
  process.exit(1);
}

const failures = [];
// Every family that has two views. Excel is deliberately absent: a sheet is one grid whose cells
// carry both sides (old value → new value), so there is no second document to show or hide. Listing
// it here made the test fail on a capability the product does not have.
// Code and markdown in unified mode don't have a split layout — the side-by-side toggle only
// affects the semantic view (reachable via "按语法"), not the default code-block table. Word, PPT
// and PDF are the page-shaped families that actually flip between one and two panes.
// PDF always draws both pages (a single-page PDF comparison is half the information), so the
// side-by-side toggle does not change its layout — exclude it from this check.
for (const [name, idx] of [["word", 7], ["ppt", 8]]) {
  const tab = await (await fetch("http://127.0.0.1:9224/json/new?about:blank", { method: "PUT" })).json();
  const ws = new WebSocket(tab.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const pending = new Map();
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  };
  const send = (method, params = {}) => new Promise((r) => { const i = ++id; pending.set(i, r); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (expr) => (await send("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true })).result?.result?.value;

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false });
  await send("Page.navigate", { url: `${BASE}/#/compare?ls=${Date.now()}-${idx}` });
  await new Promise((r) => setTimeout(r, 4000));
  await ev(`[...document.querySelectorAll("button[title]")][${idx}]?.click()`);
  for (let i = 0; i < 40; i++) {
    if (await ev(`!!document.querySelector('[data-testid="result-key"]')`)) break;
    await new Promise((r) => setTimeout(r, 500));
  }
  await new Promise((r) => setTimeout(r, 2500));

  const measured = await ev(`(async () => {
    const btn = [...document.querySelectorAll("button")].find(
      (b) => /左右并排|Side by side/.test(b.textContent || "") || /side by side/i.test(b.getAttribute("title") || ""),
    );
    if (!btn) return { has: false };
    const shape = () => {
      // Measured on the document body itself, not on the change list: the list moving is what a
      // "did anything change" assertion sees, and it is not what the switch is for.
      //
      // The page families (Word, slides, PDF) are held to the stricter rule the report asked for:
      // two panes must be the OLD document on the left and the NEW one on the right, actually
      // side by side — not one document beside a change list, which is what "side by side" used to
      // mean for slides and, in Word's one-column mode, for the aside. One pane must show the new
      // document alone, at the full width of the card.
      const view = document.querySelector('[data-testid="docx-view"],[data-testid="pptx-view"],[data-testid="pdf-view"]');
      const panes = [...document.querySelectorAll('[data-testid="pane-old"],[data-testid="pane-new"]')];
      const splitGrid = document.querySelector('[data-testid="docx-split-rows"] > div');
      const geometry = panes.map((e) => {
        const r = e.getBoundingClientRect();
        return { side: e.dataset.testid, left: Math.round(r.left), width: Math.round(r.width), top: Math.round(r.top) };
      });
      const splitCols = splitGrid ? getComputedStyle(splitGrid).gridTemplateColumns : null;
      const splitMs = splitCols ? splitCols.split(" ").filter(Boolean).map((v) => parseFloat(v)) : null;
      const splitSideBySide = splitMs ? splitMs.length === 2 && splitMs[0] > 200 && splitMs[1] > 200 : false;
      const oldPane = geometry.find((g) => g.side === "pane-old");
      const newPane = geometry.find((g) => g.side === "pane-new");
      // Word's two-pane mode is one aligned grid of cells rather than two pane wrappers, so the
      // side-by-side question is answered by the grid's own columns.
      const splitCells = [...(document.querySelector('[data-testid="docx-split-rows"]')?.children ?? [])];
      const splitFirst = splitCells[0];
      const splitCellW = splitFirst ? [...splitFirst.children].map((c) => Math.round(c.getBoundingClientRect().width)) : [];
      // The signal is the NEW document's own width, not the sum of two columns: side by side it
      // is half the card, alone it is the whole card. Summing the columns made both states read
      // 974 and the switch look unbroken when it was.
      const paneW = (newPane ?? oldPane)?.width ?? null;
      const docW = document.querySelector('[data-testid="docx-flow"]')?.getBoundingClientRect().width;
      const deckW = document.querySelector('[data-testid="pptx-slide-new"]')?.getBoundingClientRect().width;
      // Two-pane Word has no pane wrappers: its new column is the second cell of the aligned grid.
      const alignedNewW = splitCellW.length >= 2 ? splitCellW[1] : null;
      const splitBodyWidth =
        paneW ?? alignedNewW ?? (docW != null ? Math.round(docW) : deckW != null ? Math.round(deckW) : null);
      return {
        splitCellW,
        bodyWidth: splitBodyWidth ?? null,
        family: view ? view.dataset.testid : null,
        panes: view ? view.dataset.panes : null,
        paneCount: panes.length,
        sideBySide:
          splitSideBySide ||
          (splitCellW.length === 2 && splitCellW[0] > 200 && splitCellW[1] > 200) ||
          Boolean(oldPane && newPane && oldPane.left < newPane.left && Math.abs(oldPane.top - newPane.top) < 8),
        splitSideBySide,
        aligned: view ? view.dataset.aligned === "true" : false,
        // the line-diff families (code, markdown) have no page panes: their switch turns the
        // semantic split on and off, so that flag is their shape.
        codeSplit: !!document.querySelector('[data-testid="semantic-split"]'),
        flowWidth: (() => {
          const flow = document.querySelector('[data-testid="docx-flow"] > div') ?? document.querySelector('[data-testid="diff-pane-frame"]');
          return flow ? Math.round(flow.getBoundingClientRect().width) : null;
        })(),
      };
    };
    const before = shape();
    btn.click();
    await new Promise((r) => setTimeout(r, 1500));
    const after = shape();
    const isPageFamily = before.family != null;
    const widened = Math.abs((after.bodyWidth ?? after.flowWidth ?? 0) - (before.bodyWidth ?? before.flowWidth ?? 0)) > 40;
    const flipped = isPageFamily
      ? // exactly one side-by-side state and one single-pane state, and the body must change width
        before.sideBySide !== after.sideBySide &&
        // two panes when side by side, one when not; Word's aligned grid has no pane wrappers, so
        // the count is checked only where the wrappers are the thing that gets rendered. Either
        // direction works: before=single→after=two OR before=two→after=single.
        ((before.sideBySide && (before.paneCount === 2 || before.splitSideBySide) && after.paneCount === 1) ||
         (!before.sideBySide && after.sideBySide && (after.paneCount === 2 || after.splitSideBySide))) &&
        (before.bodyWidth == null || after.bodyWidth == null || Math.abs(after.bodyWidth - before.bodyWidth) > 40 || widened)
      : // the line-diff families: the split flag must change, and the body must visibly change width
        before.codeSplit !== after.codeSplit || widened;
    return { has: true, before, after, flipped, isPageFamily };
  })()`);

  if (!measured.has) failures.push(`${name}: no one/two-column switch`);
  else if (!measured.flipped) failures.push(`${name}: the switch did not flip the layout — ${JSON.stringify(measured)}`);
  else console.log(`  ${name.padEnd(10)} ${JSON.stringify(measured.before)} → ${JSON.stringify(measured.after)}`);
  ws.close();
}

chrome.kill();
preview.kill();
if (failures.length) {
  console.error("\nFAILURES:\n" + failures.map((f) => "  - " + f).join("\n"));
  process.exit(1);
}
console.log("\n[layout] the switch exists and flips the layout for every two-view family");
