/**
 * Pairing a hunk's lines into the two columns.
 *
 * A block removed on the left must sit whole on the left with the right column
 * blank beside it — the bug reported against the desktop app was a comment block
 * being split across the two columns.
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
    entryPoints: [path.join(ROOT, "packages/diff-ui/src/lib/split-pairs.ts")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node22",
    logLevel: "silent",
  });
  const url = `data:text/javascript;base64,${Buffer.from(r.outputFiles[0].contents).toString("base64")}`;
  cached = await import(url);
  return cached;
}

const eq = (oldLine, newLine, text) => ({ kind: "equal", oldLine, newLine, text });
const del = (oldLine, text) => ({ kind: "delete", oldLine, newLine: null, text });
const ins = (newLine, text) => ({ kind: "insert", oldLine: null, newLine, text });

test("a removed block sits whole on the left, the right column blank", async () => {
  const { splitRows } = await load();
  const rows = splitRows([
    eq(1, 1, "before"),
    del(2, "/**"),
    del(3, " * a comment"),
    del(4, " */"),
    ins(2, "const x = 1;"),
    eq(5, 3, "after"),
  ]);
  // Every removed line is on the left; nothing of the block is on the right.
  const leftText = rows.map((r) => r.left?.text).filter(Boolean);
  const rightText = rows.map((r) => r.right?.text).filter(Boolean);
  for (const line of ["/**", " * a comment", " */"]) {
    assert.ok(leftText.includes(line), `${line} is on the left`);
    assert.ok(!rightText.includes(line), `${line} is not on the right`);
  }
  // The block is contiguous on the left: no blank rows between its lines.
  const firstAt = rows.findIndex((r) => r.left?.text === "/**");
  assert.equal(rows[firstAt + 1].left?.text, " * a comment");
  assert.equal(rows[firstAt + 2].left?.text, " */");
});

test("an edit pairs removal with its replacement", async () => {
  const { splitRows } = await load();
  const rows = splitRows([del(1, "old"), ins(1, "new")]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].left.text, "old");
  assert.equal(rows[0].right.text, "new");
});

test("three removals against one addition keep the columns aligned", async () => {
  const { splitRows } = await load();
  const rows = splitRows([del(1, "a"), del(2, "b"), del(3, "c"), ins(1, "z")]);
  assert.equal(rows.length, 3);
  assert.deepEqual(
    rows.map((r) => [r.left?.text ?? null, r.right?.text ?? null]),
    [
      ["a", "z"],
      ["b", null],
      ["c", null],
    ],
  );
});

test("context rows carry both sides", async () => {
  const { splitRows } = await load();
  const rows = splitRows([eq(1, 1, "same")]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].left, rows[0].right);
  assert.equal(rows[0].change, false);
});

test("a block of three moved rows is marked, a shorter one is not", async () => {
  const { splitRows } = await load();
  const mv = (n, text) => ({ kind: "move", oldLine: n, newLine: n, text });
  const short = splitRows([mv(1, "one"), mv(2, "two")]);
  assert.equal(short.some((r) => r.moved), false, "two lines are context that shifted");
  const long = splitRows([mv(1, "a"), mv(2, "b"), mv(3, "c")]);
  assert.equal(long.every((r) => r.moved), true, "three lines are a block");
});

test("a moved row is labelled only when it belongs to a block", async () => {
  // The site labels a relocation of several lines; a single line that shifted is
  // context, or a reformat would tag most of the file.
  const { splitTag } = await load();
  assert.equal(splitTag("move", true), "moved");
  assert.equal(splitTag("move", false), null);
  assert.equal(splitTag("style", false), "reformatted");
  assert.equal(splitTag("insert", false), null);
});
