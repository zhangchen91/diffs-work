/**
 * The same UI contract as `test-ui.mjs`, driven by Playwright instead of ego, so CI
 * can run it without the (non-npm) ego binary.
 *
 *   node scripts/test-ui-playwright.mjs            # builds nothing: expects out/ or DIFFS_UI_BASE
 */
import { spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const PORT = process.env.DIFFS_UI_PORT ?? "5199";
const BASE = process.env.DIFFS_UI_BASE ?? `http://127.0.0.1:${PORT}`;

let server = null;
if (!process.env.DIFFS_UI_BASE) {
  server = spawn("pnpm", ["exec", "vite", "preview", "--port", PORT, "--strictPort", "--host", "127.0.0.1"], {
    cwd: path.join(ROOT, "apps/website"),
    stdio: "ignore",
  });
  for (let i = 0; i < 60; i++) {
    try {
      if ((await fetch(BASE)).ok) break;
    } catch {
      await sleep(250);
    }
  }
}

const { chromium } = await (async () => {
  try {
    return await import("playwright");
  } catch {
    const { execSync } = await import("node:child_process");
    const root = execSync("npm root -g", { encoding: "utf8" }).trim();
    return await import(path.join(root, "playwright", "index.mjs"));
  }
})();
let browser;
try {
  browser = await chromium.launch();
} catch {
  // The default launch may fail if the expected headless_shell build is absent. Fall back to
  // the full chromium build, which `playwright install chromium` always provides.
  const { readdirSync, existsSync } = await import("node:fs");
  const os = await import("node:os");
  const cache = path.join(os.homedir(), "Library/Caches/ms-playwright");
  let execPath;
  if (existsSync(cache)) {
    const builds = readdirSync(cache).filter(d => /^chromium-\d+$/.test(d)).sort((a, b) => Number(b.split("-")[1]) - Number(a.split("-")[1]));
    for (const b of builds) {
      const mac = path.join(cache, b, "chrome-mac-arm64/Google Chrome for Testing.app/Contents/MacOS/Google Chrome for Testing");
      const linux = path.join(cache, b, "chrome-linux/chrome");
      if (existsSync(mac)) { execPath = mac; break; }
      if (existsSync(linux)) { execPath = linux; break; }
    }
  }
  browser = await chromium.launch(execPath ? { executablePath: execPath } : {});
}
const page = await browser.newPage();
const failures = [];
// Verbose mode: print failures as they happen so CI logs show what went wrong.
const fail = (msg) => { failures.push(msg); console.error("  FAIL:", msg); };

const engineHits = () =>
  page.evaluate(() => {
    const m = {};
    for (const e of performance.getEntriesByType("resource")) {
      if (!e.name.includes("/engine/")) continue;
      const k = e.name.split("/engine/")[1].split("/")[0];
      m[k] = (m[k] || 0) + 1;
    }
    return m;
  });

// A build without the kernels is a supported, documented state: the code sample then
// renders the row-level TypeScript view and the semantic/AST/type assertions do not apply.
let enginesAvailable = true;
try {
  const res = await fetch(`${BASE}/engine/rules-core/diffs-engine.wasm`);
  const type = res.headers.get("content-type") ?? "";
  const bytes = new Uint8Array((await res.arrayBuffer()).slice(0, 4));
  enginesAvailable = res.ok && !type.includes("text/html") && bytes[0] === 0x00 && bytes[1] === 0x61;
} catch {
  enginesAvailable = false;
}
if (!enginesAvailable) {
  console.error("the repository ships its engines; a build without them is a packaging bug");
  process.exitCode = 1;
}

try {
  await page.goto(`${BASE}/#/compare`, { waitUntil: "networkidle" });
  await sleep(1500);

  // 1) first screen must not touch the engines
  const firstScreen = await engineHits();
  if (Object.keys(firstScreen).length) fail(`on-demand: first screen loaded ${JSON.stringify(firstScreen)}`);

  // 2) code sample: semantic + AST + types
  const chips = await page.$$("button[title]");
  const titles = await page.$$eval("button[title]", (els) => els.map((e) => e.textContent?.trim() ?? ""));
  // first sample is the TypeScript pair; match position, not copy that is free to change
  const codeIdx = titles.length > 0 ? 0 : -1;
  await chips[codeIdx >= 0 ? codeIdx : 4].click();
  // Default mode is unified (按代码块), which renders a code-block table. Wait for that first.
  await page.waitForSelector('[data-testid="diffs"], [data-testid="semantic-diff"]', { timeout: 30000 }).catch(() => {});
  await sleep(3000);
  const initial = await engineHits();
  const key = await page.$eval('[data-testid="result-key"]', (e) => e.textContent).catch(() => "");
  if (!key) fail("no result rendered for the code sample");

  if (enginesAvailable) {
    // The mode buttons (按语法 / 按行 / 按代码块) were removed: only the code-block view remains,
    // driven by the kernel's semantic hunks. Assert that the unified view rendered with the
    // expected structure — a table with change rows and syntax-coloured spans.
    const diffs = await page.$('[data-testid="diffs"], [data-testid="unified-code"], [data-testid="pierre-split"]');
    if (!diffs) {
      fail("code view did not render for the code sample");
      await page.screenshot({ path: "/tmp/ci-unified-fail.png" }).catch(() => {});
      const testids = await page.$$eval("[data-testid]", els => els.map(e => e.dataset.testid)).catch(() => []);
      console.error("  testids:", JSON.stringify(testids));
    } else {
      // The code view marks changed rows differently depending on mode: unified uses
      // `data-kind`, split uses tinted grid cells with `[data-char]` marks.
      // The new split view uses independent columns with bg-* tinted rows.
      const changeRows = await page.$$eval("[data-testid='pierre-split'] div[class*='bg-[#']", els => els.length);
      if (changeRows < 1) fail(`code view: ${changeRows} change indicators (expected >= 1)`);
      const colourSpans = await page.$$eval("span[class*='text-'], span[data-char]", els => els.length);
      if (colourSpans < 1) fail(`code view: ${colourSpans} coloured spans (expected >= 1)`);
    }
  }

  // Baseline after the code sample has fully rendered.
  const baseline = await engineHits();

  // 3) on-demand: same family twice must not refetch
  const chips2 = await page.$$("button[title]");
  await chips2[0].click();
  await sleep(4000);
  await chips2[0].click();
  await sleep(4000);
  const after = await engineHits();
  for (const [engine, n] of Object.entries(after)) {
    const first = baseline[engine] ?? 0;
    if (first && n > first) fail(`on-demand: ${engine} fetched again (${first} → ${n})`);
  }

  // 4) three themes
  for (const [i, name] of ["theme-obsidian", "theme-paper", "theme-forest"].entries()) {
    await page.click('button[aria-label="主题"], button[aria-label="Theme"]').catch(() => {});
    await sleep(300);
    // pick by position: the menu is ordered obsidian → paper → forest in both locales
    await page.locator('[role="menuitemradio"]').nth(i).click({ timeout: 3000 }).catch(() => {});
    await sleep(400);
    const cls = await page.evaluate(() => document.documentElement.className);
    if (!cls.includes(name)) fail(`theme ${name} not applied (${cls})`);
  }
} finally {
  await browser.close();
  server?.kill();
}

if (failures.length) {
  console.error("FAILURES:\n" + failures.join("\n"));
  process.exit(1);
}
console.log("[ui] playwright checks passed");
