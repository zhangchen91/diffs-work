/** Regenerate the self-loading verification fixture from the current plugin build. */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const dir = path.join(ROOT, "plugins/chrome/test/fixtures");
const bundle = readFileSync(path.join(ROOT, "plugins/chrome/dist/content.js"), "utf8");
writeFileSync(path.join(dir, "content.js"), bundle.replace("isGithubDiffPage(location.href)", "true"));
console.log("fixture content.js refreshed from dist/content.js");
