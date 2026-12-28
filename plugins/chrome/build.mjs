/**
 * Build the Chrome/Edge bundle: dist/ contains exactly what you load as an
 * unpacked extension (manifest + background + content + popup + icons).
 *   node build.mjs         → dist/
 *   node build.mjs --zip   → diffs-work-extension-<version>.zip
 */
import { cp, mkdir, rm, readFile, writeFile, readdir } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ROOT = path.resolve(fileURLToPath(new URL(".", import.meta.url)));
const DIST = path.join(ROOT, "dist");

await rm(DIST, { recursive: true, force: true });
await mkdir(DIST, { recursive: true });

const manifest = JSON.parse(await readFile(path.join(ROOT, "manifest.json"), "utf8"));

// All three entry points are TypeScript; each becomes one self-contained file because
// MV3 service workers and content scripts cannot import from a shared bundle.
const { build } = await import("esbuild");
// The panel colours lines from the site's language table (`@diffs/core-code`), so a keyword is a
// keyword on every surface. The extension declares no runtime dependencies — it bundles — so the
// workspace package is aliased to its source instead of resolving through node_modules.
const ALIAS = {
  "@diffs/core-code": path.join(ROOT, "../../packages/core-code/src/index.ts"),
  "@diffs/diff-core": path.join(ROOT, "../../packages/diff-core/src/index.ts"),
  "@diffs/engine-bundle": path.join(ROOT, "../../packages/engine-bundle/src/index.ts"),
  "@diffs/engine-core": path.join(ROOT, "../../packages/engine-bundle/src/rules-core.ts"),
  "@diffs/diff-ui": path.join(ROOT, "../../packages/diff-ui/src/index.ts"),
  "@diffs/diff-ui-hub": path.join(ROOT, "../../packages/diff-ui/src/lib/github-hub.ts"),
  react: path.join(ROOT, "../../node_modules/.pnpm/react@19.3.1/node_modules/react"),
  "react-dom/client": path.join(ROOT, "../../node_modules/.pnpm/react-dom@19.3.1_react@19.3.1/node_modules/react-dom/client.js"),
};
await build({
  entryPoints: [path.join(ROOT, "src/background.ts")],
  outfile: path.join(DIST, "background.js"),
  bundle: true,
  format: "esm",
  platform: "browser",
  target: "es2022",
  legalComments: "none",
  logLevel: "warning",
  alias: ALIAS,
});
await build({
  entryPoints: [path.join(ROOT, "src/content.ts")],
  outfile: path.join(DIST, "content.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  legalComments: "none",
  logLevel: "warning",
  alias: ALIAS,
});
await build({
  entryPoints: [path.join(ROOT, "src/popup.ts")],
  outfile: path.join(DIST, "popup/popup.js"),
  bundle: true,
  format: "iife",
  platform: "browser",
  target: "es2022",
  legalComments: "none",
  logLevel: "warning",
  alias: ALIAS,
});
// static popup assets travel next to the compiled script
for (const f of await readdir(path.join(ROOT, "popup"))) {
  if (f.endsWith(".js")) continue;
  await cp(path.join(ROOT, "popup", f), path.join(DIST, "popup", f));
}
await mkdir(path.join(DIST, "icons"), { recursive: true });
for (const s of [16, 32, 48, 128]) {
  await cp(path.join(ROOT, `icons/icon${s}.png`), path.join(DIST, `icons/icon${s}.png`));
}
// The review tab is an extension-owned page: same DiffPane and site CSS as /hub, no remote site.
await mkdir(path.join(DIST, "review"), { recursive: true });
await build({
  entryPoints: [path.join(ROOT, "review/app.tsx")],
  outfile: path.join(DIST, "review/app.js"),
  bundle: true, format: "iife", platform: "browser", target: "es2022",
  legalComments: "none", logLevel: "warning", alias: ALIAS,
});
await cp(path.join(ROOT, "review/index.html"), path.join(DIST, "review/index.html"));
const assetDir = path.join(ROOT, "../../apps/website/out/assets");
const siteCss = (await readdir(assetDir)).find((f) => /^index-.*\.css$/.test(f));
if (siteCss) await cp(path.join(assetDir, siteCss), path.join(DIST, "review/app.css"));

await cp(path.join(ROOT, "../../apps/website/public/engine/rules-core/diffs-engine.wasm"), path.join(DIST, "engine.wasm"));
await writeFile(path.join(DIST, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

console.log(`[extension] dist/ ready — version ${manifest.version}, mv3`);

if (process.argv.includes("--zip")) {
  const out = path.join(ROOT, `diffs-work-extension-${manifest.version}.zip`);
  await rm(out, { force: true });
  execFileSync("zip", ["-rq", out, "."], { cwd: DIST });
  console.log(`[extension] ${path.basename(out)}`);
}
