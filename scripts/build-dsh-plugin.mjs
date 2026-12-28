/** Bundle plugins/dsh/src/index.ts → lib/index.js (host) and src/client/index.ts → lib/client.js (browser). */
import { build } from "esbuild";
import { copyFile, mkdir, readFile } from "node:fs/promises";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const PLUGIN = path.join(ROOT, "plugins/dsh");
const BUILD_STAMP = new Date().toISOString().replace(/[-:T]/g, "").slice(0, 14);

/** The compiled site stylesheet, for our renderer's Tailwind classes. */
function readSiteCss() {
  const assets = path.join(ROOT, "apps/website/out/assets");
  // ponytail: fail fast, never ship a bundle with an empty stylesheet — without
  // the site CSS every diff view renders unstyled, which looks like a broken
  // plugin and is far costlier to debug than a clear build error.
  if (!existsSync(assets)) throw new Error("website CSS missing: run `pnpm build:website` before `pnpm build:plugin`");
  const css = readdirSync(assets).filter((name) => name.endsWith(".css"));
  if (css.length === 0) throw new Error("no CSS in apps/website/out/assets: run `pnpm build:website` first");
  // The entry stylesheet is the largest; the rest are chunks.
  const largest = css
    .map((name) => ({ name, size: readFileSync(path.join(ROOT, "apps/website/out/assets", name)).length }))
    .sort((a, b) => b.size - a.size)[0];
  return readFileSync(path.join(ROOT, "apps/website/out/assets", largest.name), "utf8");
}

/** The shell shares these into the frozen module table; every one stays external. */
const PLATFORM_MODULES = [
  "react",
  "react/jsx-runtime",
  "react-dom",
  "react-dom/client",
  "@deepseek-ai/cordis",
  "@deepseek-ai/dsh-client-ui-slots",
  "@deepseek-ai/dsh-client-web-react",
  "@deepseek-ai/dsh-client-ui-primitives",
  "@deepseek-ai/dsh-client-ui-attachment",
  "@deepseek-ai/dsh-client-schema-form",
];

/**
 * CSS Modules shim: the ported panel imports `css from './PendingPanel.module.css'`
 * and reads `css.someClass`. We parse the file for class names and export a plain
 * map, injecting the stylesheet once at factory execution. Hashed class names
 * are unnecessary here — there is only one module file.
 */
const cssModules = {
  name: "dsh-css-modules",
  setup(b) {
    b.onResolve({ filter: /\.module\.css$/ }, (args) => ({
      path: path.resolve(args.resolveDir, args.path),
      namespace: "dsh-css",
    }));
    b.onLoad({ filter: /.*/, namespace: "dsh-css" }, async (args) => {
      const css = await readFile(args.path, "utf8");
      const names = [...css.matchAll(/\.([A-Za-z_][\w-]*)/g)].map((m) => m[1]);
      const map = Object.fromEntries(names.map((n) => [n, n]));
      const tag = `dsh-diff-approval-${path.basename(args.path)}`;
      return {
        contents: [
          `if (typeof document !== 'undefined' && !document.querySelector('style[data-diff-css=' + ${JSON.stringify(JSON.stringify(tag))} + ']')) {`,
          `  var s = document.createElement('style'); s.setAttribute('data-diff-css', ${JSON.stringify(tag)}); s.textContent = ${JSON.stringify(css)}; document.head.appendChild(s);`,
          `}`,
          `export default ${JSON.stringify(map)};`,
        ].join("\n"),
        loader: "js",
        resolveDir: path.dirname(args.path),
      };
    });
  },
};

// Browser half: CJS closure-factory. The banner opens the factory (whose `require`
// is the loader's module table), so every external import — React, the shell's
// primitives — resolves from the host at factory execution, never from a second
// bundled copy. This is the shape the reference plugin ships.
await build({
  entryPoints: [path.join(PLUGIN, "src/client/index.ts")],
  outfile: path.join(PLUGIN, "lib/client.js"),
  bundle: true,
  platform: "browser",
  format: "cjs",
  target: "es2022",
  sourcemap: false,
  legalComments: "none",
  jsx: "automatic",
  external: PLATFORM_MODULES,
  plugins: [cssModules],
  define: {
    __DIFFS_BUILD_STAMP__: JSON.stringify(BUILD_STAMP),
    __DIFFS_SITE_CSS__: JSON.stringify(readSiteCss()),
    "process.env.NODE_ENV": JSON.stringify("production"),
  },
  banner: {
    js: `window.__ModuleLoader__.load({ id: "@diffs/dsh-plugin", factory: (require) => { var module = { exports: {} }; var exports = module.exports;`,
  },
  footer: { js: "return module.exports; } });" },
  logLevel: "info",
});

// The kernels ship with the package.
const KERNEL_SRC = path.join(ROOT, "apps/website/public/engine/rules-core/diffs-engine.wasm");
const KERNEL_DST = path.join(PLUGIN, "engine/diffs-engine.wasm");
if (existsSync(KERNEL_SRC)) {
  await mkdir(path.dirname(KERNEL_DST), { recursive: true });
  await copyFile(KERNEL_SRC, KERNEL_DST);
}

// Host half.
await build({
  entryPoints: [path.join(PLUGIN, "src/index.ts")],
  outfile: path.join(PLUGIN, "lib/index.js"),
  bundle: true,
  platform: "node",
  format: "esm",
  target: "node22",
  sourcemap: false,
  legalComments: "none",
  external: ["@deepseek-ai/*"],
  logLevel: "info",
});
