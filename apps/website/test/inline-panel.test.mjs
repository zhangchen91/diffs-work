import assert from "node:assert/strict";
import test from "node:test";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

/**
 * Load the extension's panel the way its build does.
 *
 * The panel imports its tokenizer with a real relative specifier (`./highlight`), because esbuild
 * is what bundles the extension and a content script ships without a resolver of its own. Node's
 * type-stripping loader needs the `.ts` suffix and would also have to resolve `@diffs/core-code`
 * from a package that deliberately declares no runtime dependencies. So this suite bundles the
 * module first — same code, same module graph as the shipped panel — and imports the bundle.
 */
async function loadPanel() {
  const { build } = await import("esbuild");
  const result = await build({
    entryPoints: [path.join(ROOT, "plugins/chrome/src/inline-panel.ts")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    logLevel: "silent",
    alias: {
      "@diffs/core-code": path.join(ROOT, "packages/core-code/src/index.ts"),
      "@diffs/diff-core": path.join(ROOT, "packages/diff-core/src/index.ts"),
    },
  });
  const code = Buffer.from(result.outputFiles[0].contents).toString("utf8");
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const { lineDiff } = await loadPanel();

const shape = (a, b) => lineDiff(a, b).map((r) => `${r.op}:${r.text}`);

test("the panel's diff names additions, deletions and unchanged lines", () => {
  // The extension drew this comparison in a new tab until now; the same rows have to be right on
  // the page, because there is no second chance to show them once the panel is dismissed.
  // A replacement reads delete-then-insert, the order `splitRows` pairs on and the order a diff
  // is read in. The old assertion had them the other way round, which made the two-column view
  // pair the wrong lines.
  assert.deepEqual(shape("a\nb\nc", "a\nB\nc\nd"), [
    "same:a",
    "del:b",
    "add:B",
    "same:c",
    "add:d",
  ]);
});

test("line numbers follow each side independently", () => {
  const rows = lineDiff("one\ntwo", "zero\none\ntwo");
  assert.deepEqual(
    rows.map((r) => [r.op, r.oldNo, r.newNo]),
    [
      ["add", null, 1],
      ["same", 1, 2],
      ["same", 2, 3],
    ],
  );
});

test("an empty side is all additions, not a crash", () => {
  // An empty old side is one empty line: it is deleted, then the addition follows.
  assert.deepEqual(shape("", "x"), ["del:", "add:x"]);
});
