/**
 * Compile each plugin's src/bin.ts into lib/bin.js (one self-contained ESM bin per plugin).
 *
 * Plugins depend on @diffs/diff-tool and @diffs/shared via the workspace. pnpm links those into
 * apps/cli/node_modules, so we point esbuild there as a fallback node path — the same packages
 * the CLI bundles. Bundling keeps each plugin installable without dragging workspace packages.
 *
 * Usage: node scripts/build-plugins.mjs [git|claude-code|all]   (default: all)
 */
import { build } from "esbuild";
import { chmod, copyFile, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const PLUGINS = path.join(ROOT, "plugins");
const NODE_PATHS = [
  path.join(ROOT, "node_modules"),
  path.join(ROOT, "apps/cli/node_modules"),
];

const ALL = [
  { name: "git", entry: "src/bin.ts" },
  { name: "claude-code", entry: "src/bin.ts" },
];

const want = process.argv[2] ?? "all";
const targets = want === "all" ? ALL : ALL.filter((t) => t.name === want);
if (targets.length === 0) {
  console.error(`unknown plugin: ${want}`);
  process.exit(1);
}

for (const t of targets) {
  const outfile = path.join(PLUGINS, t.name, "lib/bin.js");
  await build({
    entryPoints: [path.join(PLUGINS, t.name, t.entry)],
    outfile,
    bundle: true,
    platform: "node",
    format: "esm",
    target: "node22",
    external: ["node:*"],
    nodePaths: NODE_PATHS,
    legalComments: "none",
    logLevel: "info",
  });
  const body = await readFile(outfile, "utf8");
  if (!body.startsWith("#!")) await writeFile(outfile, `#!/usr/bin/env node\n${body}`);
  await chmod(outfile, 0o755);
  console.log(`built plugins/${t.name}/lib/bin.js`);
  // claude-code ships an installable plugin package; keep its bundled bin in sync so hooks and
  // the MCP entry point always run the same code as the source bin.
  if (t.name === "claude-code") {
    const packaged = path.join(PLUGINS, "claude-code/claude-plugin/lib/bin.js");
    const { mkdir } = await import("node:fs/promises");
    await mkdir(path.dirname(packaged), { recursive: true });
    await copyFile(outfile, packaged);
    await chmod(packaged, 0o755);
    console.log(`synced plugins/claude-code/claude-plugin/lib/bin.js`);
  }
}
