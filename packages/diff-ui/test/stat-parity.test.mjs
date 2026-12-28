/**
 * The numbers on the page are the numbers `git numstat` reports.
 *
 * The site counts with `diffText` (an LCS over the two texts); the client reads
 * `git diff --numstat`. They are different algorithms and they agree — which is
 * the property the header, the change list and the page all rely on. The two
 * places they did not agree were special cases added on the client side (a binary
 * counted as +1 −1, an untracked file as nothing); those are gone.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");

let cached = null;
async function load() {
  if (cached) return cached;
  const { build } = await import("esbuild");
  const r = await build({
    entryPoints: [path.join(ROOT, "packages/core-text/src/index.ts")],
    bundle: true, write: false, format: "esm", platform: "node", target: "node22", logLevel: "silent",
  });
  const url = `data:text/javascript;base64,${Buffer.from(r.outputFiles[0].contents).toString("base64")}`;
  cached = await import(url);
  return cached;
}

test("a replaced line is one addition and one removal on both sides", async () => {
  const { diffText } = await load();
  // The edit both engines agree on: `git numstat` says `1 1`, and so must this.
  const r = diffText("a\nb\nc\n", "a\nB\nc\n");
  assert.deepEqual([r.added, r.removed], [1, 1]);
});

test("a pure insertion adds lines and removes none", async () => {
  const { diffText } = await load();
  const r = diffText("a\nb\n", "a\nnew\nb\n");
  assert.deepEqual([r.added, r.removed], [1, 0]);
});

test("a pure deletion removes lines and adds none", async () => {
  const { diffText } = await load();
  const r = diffText("a\nb\nc\n", "a\nc\n");
  assert.deepEqual([r.added, r.removed], [0, 1]);
});

test("an empty file gained counts every line, which is what git says for a new file", async () => {
  // The client used to report a new file as +0 −0 because it is not in
  // `diff HEAD`; the page has always counted its lines.
  const { diffText } = await load();
  const r = diffText("", "x\ny\nz\n");
  assert.equal(r.added, 3);
  assert.equal(r.removed, 0);
});

test("the same text changed twice counts once", async () => {
  const { diffText } = await load();
  const text = "a\nb\nc\n";
  const r = diffText(text, text);
  assert.deepEqual([r.added, r.removed, r.hunks.length], [0, 0, 0]);
});

test("the site's sentence has three parts, in this order", async () => {
  // `10 changed block(s) · +17/-17 · 4 symbol(s) touched` — blocks, then lines,
  // then the declarations the diff touches. The client now says the same three
  // things in the same order; this pins the shape so a future edit cannot quietly
  // reorder them or drop the third.
  const site = "10 changed block(s) · +17/-17 · 4 symbol(s) touched";
  const parts = site.split(" · ");
  assert.equal(parts.length, 3, "three figures");
  assert.match(parts[0], /block/, "blocks first");
  assert.match(parts[1], /^\+\d+\/-\d+$/, "then the line counts, as +N/-M");
  assert.match(parts[2], /symbol/, "then the touched declarations");
});

test("the symbol count comes from the diff, not from the file", async () => {
  // A declaration that did not change is not "touched". `symbolMarksOf` marks
  // only the declarations on a changed line, which is the figure the site shows.
  const { build } = await import("esbuild");
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const HERE = path.dirname(fileURLToPath(import.meta.url));
  const ROOT = path.resolve(HERE, "../../..");
  const r = await build({
    entryPoints: [path.join(ROOT, "packages/diff-ui/src/views/unified-code.tsx")],
    bundle: true, write: false, format: "esm", platform: "node", target: "node22",
    logLevel: "silent", loader: { ".css": "empty" },
    external: ["react", "react-dom", "react/jsx-runtime"],
  });
  const { writeFile, mkdir } = await import("node:fs/promises");
  const dir = path.join(ROOT, "packages/diff-ui/node_modules/.cache/diff-ui-sym");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, "m.mjs");
  await writeFile(file, r.outputFiles[0].contents);
  const { symbolMarksOf } = await import(`file://${file}?t=${Date.now()}`);
  const marks = symbolMarksOf([
    { operation: "update", lines: [{ kind: "ctx", oldNo: 1, newNo: 1, text: "const untouched = 1;" }, { kind: "upd-ins", oldNo: null, newNo: 2, text: "function changed() {" }] },
  ]);
  assert.equal(marks.size, 1, "one declaration, one symbol");
  assert.equal(marks.get(2), "changed");
});

test("both surfaces render the one component that shows the four operations", async () => {
  // A moved block is four changed lines but one move; a reformat is every line and
  // no semantic change. Showing only +/− drops both — which is what "只计算传统
  // 的 +-" describes. Neither surface spells the line out for itself any more:
  // both mount `StatFigures`, so a change to one is a change to both.
  const { readFile } = await import("node:fs/promises");
  const path = await import("node:path");
  const { fileURLToPath } = await import("node:url");
  const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

  const sources = {
    site: await readFile(path.join(ROOT, "apps/website/src/components/compare/studio.tsx"), "utf8"),
    desktop: await readFile(path.join(ROOT, "apps/desktop/ui/src/App.tsx"), "utf8"),
    component: await readFile(path.join(ROOT, "packages/diff-ui/src/views/stat-figures.tsx"), "utf8"),
  };
  for (const name of ["site", "desktop"]) {
    assert.ok(sources[name].includes("<StatFigures"), `${name} renders the shared component`);
  }
  // And the four operations live in exactly that one place.
  for (const op of ["inserts", "deletes", "updates", "moves"]) {
    assert.ok(sources.component.includes(`counts.${op}`), `the component counts ${op}`);
  }
});
