/** Bundle apps/dsh-plugin/src/index.ts → apps/dsh-plugin/lib/index.js (plain ESM, node). */
import { build } from "esbuild";
import { copyFile, mkdir } from "node:fs/promises";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
/** Stamp the browser half so a running page can report which build it loaded. */
const BUILD_STAMP = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);

/**
 * The compiled site stylesheet, for injection into the host page.
 *
 * Read at build time as a constant: its file name carries a content hash and the file does not
 * exist on a clean checkout, so importing it by name would break the build on CI. Without it the
 * card still works; only the opt-in site view needs the styles.
 * @returns the CSS text, or an empty string when the site has not been built.
 */
function readSiteCss() {
  const assets = path.join(ROOT, "apps/website/out/assets");
  if (!existsSync(assets)) return "";
  const css = readdirSync(assets).filter((name) => name.endsWith(".css"));
  if (css.length === 0) return "";
  // The entry stylesheet is the largest; the rest are chunks.
  const largest = css
    .map((name) => ({ name, size: readFileSync(path.join(assets, name)).length }))
    .sort((left, right) => right.size - left.size)[0];
  return readFileSync(path.join(assets, largest.name), "utf8");
}

// Browser half: TypeScript source → one IIFE for the client module table.
// It must stay a single self-contained file (no imports survive), because the host
// loads it through `window.__ModuleLoader__.load`, not through a bundler.
await build({
  entryPoints: [path.join(ROOT, "apps/dsh-plugin/src/client.ts")],
  outfile: path.join(ROOT, "apps/dsh-plugin/lib/client.js"),
  bundle: true,
  platform: "browser",
  format: "iife",
  target: "es2022",
  sourcemap: false,
  legalComments: "none",
  // React comes from the host's module table, never a second copy. Bundling it is what made the
  // site's view fail with "Invalid hook call / Cannot read properties of null (reading 'useState')":
  // its hooks ran against a React instance whose dispatcher was never set. Everything else stays
  // inline, because the host loads one self-contained file.
  // React stays bundled: the host hands a plugin one entry point and its factory calls
  // `require("react")`, but a bundle-format IIFE cannot resolve an import against that table at
  // module-evaluation time, and every shim tried (eager export, lazy export, Proxy default) made all
  // 55 client entries fail to import. The card therefore never mounts the site's React tree; it
  // draws its own rows, which is why it works.
  external: [],
  define: {
    __DIFFS_BUILD_STAMP__: JSON.stringify(BUILD_STAMP),
    // The site's stylesheet, when the site has been built. Its name carries a content hash, and on a
    // clean checkout the file does not exist yet — so it is injected as a constant and the bundle
    // builds either way. Without it the card's own renderer still works; only the opt-in site view
    // needs it.
    __DIFFS_SITE_CSS__: JSON.stringify(readSiteCss()),
  },
  // The site's compiled stylesheet rides along: the card renders the site's own `RichHunkView`,
  // which paints with Tailwind classes the host does not ship. It carries no preflight reset, so
  // injecting it cannot restyle the host.
  loader: { ".css": "text" },
  logLevel: "info",
});

// The kernels ship with the package: the host half loads them from ./engine.
// A fresh clone has none (they are build inputs), and the plugin still works without
// them: the tool degrades to the TypeScript diff, which is the documented behaviour.
const KERNEL_SRC = path.join(ROOT, "apps/website/public/engine/rules-core/diffs-engine.wasm");
const KERNEL_DST = path.join(ROOT, "apps/dsh-plugin/engine/diffs-engine.wasm");
if (existsSync(KERNEL_SRC)) {
  await mkdir(path.dirname(KERNEL_DST), { recursive: true });
  await copyFile(KERNEL_SRC, KERNEL_DST);
} else {
  console.warn("[dsh-plugin] no rules-core.wasm to ship: the plugin will use the TypeScript engines");
}

await build({
  entryPoints: [path.join(ROOT, "apps/dsh-plugin/src/index.ts")],
  outfile: path.join(ROOT, "apps/dsh-plugin/lib/index.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: false,
  legalComments: "none",
  // schemastery is resolved at runtime from the dsh installation, never bundled
  // Resolved at runtime from the dsh installation, never bundled: these are the harness's own
  // service packages, and a second copy would break the single-instance services they carry.
  external: ["@deepseek-ai/schemastery"],
  logLevel: "info",
});
