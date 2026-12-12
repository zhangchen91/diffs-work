/**
 * Fast browser-extension check with ego, no Chrome Web Store and no clone-and-install.
 *
 *   ego-browser nodejs scripts/ego-extension-debug.js
 *
 * It injects the freshly built dist/content.js into the current ego page with stubbed chrome
 * APIs and the GitHub-URL guard bypassed, then reports what the plugin painted. Point the page
 * at a local mirror of a GitHub commit diff (built from the GitHub API) to iterate in seconds.
 */
const fs = await import("node:fs/promises");
const ROOT = "/Users/zhangchen/WorkBuddy/diffs.work";
let source = await fs.readFile(`${ROOT}/plugins/chrome/dist/content.js`, "utf8");
// The fixture is served from localhost, so make the GitHub-only guard unconditional here.
source = source.replace("isGithubDiffPage(location.href)", "true");

const task = await taskSpace("extension-debug");
const page = task.page("p1");
// Block GitHub assets so the captured HTML stays a static DOM baseline.
await page.cdp("Network.enable");
await page.cdp("Network.setBlockedURLs", { urls: ["*github.com/*"] });
// Real GitHub commit HTML captured from the API/web page; serve the fixtures dir with
// `python3 -m http.server 8799 -d plugins/chrome/test/fixtures` before running.
await page.cdp("Network.enable");
await page.cdp("Network.setBlockedURLs", { urls: ["*github.com/*"] });
// Inject on every document, not just the current one, so reload keeps the effect.
await page.cdp("Page.addScriptToEvaluateOnNewDocument", {
  source: 'window.__dwsRun=function(){' + 'window.chrome={runtime:{id:"debug",onMessage:{addListener(){}},sendMessage(){}},storage:{local:{get:(_k,cb)=>cb({}),set(){}}}};' + source + '};if(document.readyState!=="loading")window.__dwsRun();else window.addEventListener("DOMContentLoaded",window.__dwsRun);',
});
await page.goto("http://127.0.0.1:8799/github-commit.html", { timeout: 30000 });
const before = await page.evaluate(() => ({
  url: location.href,
  rows: document.querySelectorAll("tr.diff-line-row").length,
}));
await page.waitForTimeout(900);
const painted = await page.evaluate(() => ({
  inlineRows: document.querySelectorAll("td[data-diffs-work-inline]").length,
  deletions: document.querySelectorAll(".diffs-work-del").length,
  insertions: document.querySelectorAll(".diffs-work-ins").length,
  notes: document.querySelectorAll(".diffs-work-note").length,
  moves: document.querySelectorAll("tr[data-diffs-work-move]").length,
}));
console.log("PAGE", JSON.stringify(before));
console.log("WARNINGS", "injected via CDP (survives reload)");
console.log("PAINTED", JSON.stringify(painted));
const samples = await page.evaluate(() => [...document.querySelectorAll("td[data-diffs-work-inline]")]
  .filter((c) => c.textContent.includes("buf"))
  .slice(0, 3)
  .map((c) => ({
    text: c.textContent.slice(0, 110),
    del: [...c.querySelectorAll(".diffs-work-del")].map((n) => n.textContent),
    ins: [...c.querySelectorAll(".diffs-work-ins")].map((n) => n.textContent),
    note: [...c.querySelectorAll(".diffs-work-note")].map((n) => n.textContent),
  })));
console.log("ANCHOR_SAMPLES", JSON.stringify(samples));
const rowCells = await page.evaluate(() => {
  const c = [...document.querySelectorAll("td[data-diffs-work-inline]")].find((x) => x.textContent.includes("Show an Outline"));
  const tr = c?.closest("tr");
  return [...(tr?.querySelectorAll("td") ?? [])].map((td) => ({
    cls: td.className.slice(0, 40), text: td.textContent.slice(0, 20), display: td.style.display,
  }));
});
console.log("ROW_CELLS", JSON.stringify(rowCells));
// Reload in the same CDP session: the injection is registered for every new document, so the
// effect must survive a refresh exactly like a real extension content script.
await page.reload({ timeout: 30000 });
await page.waitForTimeout(900);
const afterReload = await page.evaluate(() => ({
  inlineRows: document.querySelectorAll("td[data-diffs-work-inline]").length,
  deletions: document.querySelectorAll(".diffs-work-del").length,
  insertions: document.querySelectorAll(".diffs-work-ins").length,
  moves: document.querySelectorAll("tr[data-diffs-work-move]").length,
}));
console.log("AFTER_RELOAD", JSON.stringify(afterReload));
await page.evaluate(() => {
  const c = [...document.querySelectorAll("td[data-diffs-work-inline]")].find((x) => x.textContent.includes("Show an Outline"));
  c?.scrollIntoView({ block: "center" });
});
await page.waitForTimeout(400);
await page.screenshot({ path: "/tmp/plugin-baseline.png" });
console.log("SCREENSHOT /tmp/plugin-baseline.png");
