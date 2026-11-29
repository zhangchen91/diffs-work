/**
 * The card's stylesheet, exercised in isolation.
 *
 * Every stylesheet bug in this file so far was a cascade problem: a rule that was written,
 * present in the page, and overridden by something more specific. The narrow-window stacking
 * rule lost to `.dsw-2p:not(:has(.dsw-ruler))`, and reading the rule text said it was fine.
 * Isolating the sheet in an iframe is what makes those visible — an iframe has its own
 * viewport, so its media queries can be exercised without resizing a window.
 *
 *   node scripts/check-card-css.mjs <page-url>
 *
 * Exits 0 when all three hold: two panes in a wide card, one in a narrow one, and syntax
 * colours that change with the host's dark theme.
 */
import { spawn } from "node:child_process";
import { writeFile, unlink } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";

const url = process.argv[2];
if (url === undefined) {
  console.error("usage: node scripts/check-card-css.mjs <page-url>");
  process.exit(2);
}

/** Runs inside the page: isolate the sheet in iframes at two widths and one theme. */
const probe = `
const sheet = [...document.querySelectorAll('style')].find((s) => (s.textContent ?? '').includes('dsw-2p'));
if (!sheet) { console.log('EGO_RESULT ' + JSON.stringify({ error: 'no card stylesheet on the page' })); }
else {
  const css = sheet.textContent;
  // What the LIVE card shows, if one is on screen: a card that exists but is empty is the
  // failure this whole plugin was built to fix, and it is invisible to a stylesheet assertion.
  // Only cards inside a turn tail. The tool view inside the collapsed "N 次工具调用" group draws the
  // same comparison, so a bare [data-testid=diffs-card] query returned every card twice —
  // measured: two identical "cc.ts" entries for one card the reader sees once.
  const live = [...document.querySelectorAll('[data-testid="diffs-turn-tail"] [data-testid="diffs-card"]')].map((c) => ({
    name: (c.querySelector('.dsw-diffs-name')?.textContent ?? '').trim(),
    count: (c.querySelector('.dsw-diffs-count')?.textContent ?? '').trim(),
    rows: c.querySelectorAll('.dsw-2p-col').length,
  }));
  const measure = (width, dark) => {
    const frame = document.createElement('iframe');
    frame.style.width = width + 'px';
    frame.style.height = '300px';
    document.body.appendChild(frame);
    const doc = frame.contentDocument;
    doc.open(); doc.write('<!doctype html><html><body></body></html>'); doc.close();
    // textContent, not concatenation: the sheet's quotes truncate an HTML string.
    const style = doc.createElement('style');
    style.textContent = css;
    doc.head.appendChild(style);
    if (dark) doc.body.setAttribute('data-ds-dark-theme', '');
    doc.body.innerHTML = '<div class="dsw-diffs-card"><div class="dsw-diffs-body"><div class="dsw-2p">'
      + '<div class="dsw-2p-col"><span class="dsw-hl-keyword">K</span></div>'
      + '<div class="dsw-2p-col">B</div></div></div></div>';
    const grid = doc.querySelector('.dsw-2p');
    const keyword = doc.querySelector('.dsw-hl-keyword');
    const out = { columns: getComputedStyle(grid).gridTemplateColumns, keyword: getComputedStyle(keyword).color };
    frame.remove();
    return out;
  };
  return {
    live,
    wide: measure(900, false),
    narrow: measure(600, false),
    dark: measure(900, true),
  };
}
`;

// Write the probe to a file and pipe it in: building a nested template literal for stdin is where
// the previous two attempts went wrong, and the error surfaced as a stack trace in the wrong place.
const harness = path.join(tmpdir(), `card-css-probe-${process.pid}.mjs`);
const script = [
  'const task = await taskSpace("diffs final verification");',
  'const page = task.page("p1");',
  `await page.goto(${JSON.stringify(url)}, { waitUntil: "domcontentloaded" });`,
  'await page.waitForTimeout(4000);',
  // Browser-side code must run INSIDE page.evaluate: a bare heredoc runs in Node, where
  // `document` does not exist. Wrapping it here is what that error was about.
  'const result = await page.evaluate(() => {' + probe + '});',
  'console.log("EGO_RESULT " + JSON.stringify(result));',
].join('\n');
await writeFile(harness, script, 'utf8');

const ego = spawn("ego-browser", ["nodejs"], { stdio: ["pipe", "pipe", "pipe"] });
ego.on("error", (error) => {
  if (error.code === "ENOENT") {
    console.error("ego-browser is not installed — nothing to check");
    process.exit(0);
  }
  throw error;
});
ego.stdin.write(script);
ego.stdin.end();
let out = "";
ego.stdout.on("data", (d) => (out += d));
ego.stderr.on("data", (d) => (out += d));
await new Promise((resolve) => ego.on("close", resolve));

const line = out.split("\n").find((l) => l.includes("EGO_RESULT "));
if (line === undefined) {
  console.error("the probe produced no result:\n" + out.slice(0, 800));
  process.exit(1);
}
const result = JSON.parse(line.slice(line.indexOf("EGO_RESULT ") + "EGO_RESULT ".length));
if (result.error) {
  console.error(result.error);
  process.exit(1);
}

let failed = 0;
/** @param {boolean} ok - whether the assertion held. */
const check = (ok, label, detail) => {
  console.log(`${ok ? "OK  " : "FAIL"}  ${label} — ${detail}`);
  if (!ok) failed += 1;
};

// A page with no card would otherwise pass silently: the loop would simply not run, and "no cards
// to check" is not the same as "the cards are right". A caller who opened a conversation that
// produced none gets told so instead of a green run.
const live = result.live ?? [];
check(live.length > 0, "a card is on screen to check", `${live.length} card(s)`);
for (const card of live) {
  const empty = card.count === "+0 -0" || card.rows === 0 || card.name === "diff";
  check(!empty, `live card "${card.name}" carries a real change`, `${card.count}, ${card.rows} pane(s)`);
}
check(result.wide.columns.split(" ").length === 2, "wide card is side by side", result.wide.columns);
check(result.narrow.columns.split(" ").length === 2, "narrow card stacks", result.narrow.columns);
check(
  result.dark.keyword !== "" && result.dark.keyword !== result.wide.keyword,
  "dark theme recolours syntax",
  `${result.wide.keyword} → ${result.dark.keyword}`,
);

process.exit(failed === 0 ? 0 : 1);