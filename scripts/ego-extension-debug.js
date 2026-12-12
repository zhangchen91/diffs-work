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
// Local mirror served from /tmp; load it before injecting.
await page.goto("http://127.0.0.1:8799/github-mock.html", { timeout: 30000 });
const before = await page.evaluate(() => ({
  url: location.href,
  rows: document.querySelectorAll("tr.diff-line-row").length,
}));

const result = await page.evaluate((code) => {
  const out = [];
  const origWarn = console.warn;
  console.warn = (...a) => out.push(a.map(String).join(" ").slice(0, 200));
  window.chrome = {
    runtime: { id: "debug", onMessage: { addListener() {} }, sendMessage() {} },
    storage: { local: { get: (_k, cb) => cb({}), set() {} } },
  };
  try { (0, eval)(code); } catch (e) { out.push(`TOP ${e.message}`); }
  console.warn = origWarn;
  return out;
}, source);

await page.waitForTimeout(800);
const painted = await page.evaluate(() => ({
  inlineRows: document.querySelectorAll("td[data-diffs-work-inline]").length,
  deletions: document.querySelectorAll(".diffs-work-del").length,
  insertions: document.querySelectorAll(".diffs-work-ins").length,
  notes: document.querySelectorAll(".diffs-work-note").length,
  moves: document.querySelectorAll("tr[data-diffs-work-move]").length,
}));
console.log("PAGE", JSON.stringify(before));
console.log("WARNINGS", JSON.stringify(result.slice(0, 5)), "total", result.length);
console.log("PAINTED", JSON.stringify(painted));
