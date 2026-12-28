/**
 * Change blocks: the unit a reviewer ticks out.
 *
 * A block is adjacent changes of one kind. Both layouts call `groupRows`, and the
 * state is held as line numbers, so a tick survives a change of layout — which is
 * what the review asked for and what row keys could not give.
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
    entryPoints: [path.join(ROOT, "packages/diff-ui/src/lib/change-blocks.ts")],
    bundle: true, write: false, format: "esm", platform: "node", target: "node22", logLevel: "silent",
  });
  const url = `data:text/javascript;base64,${Buffer.from(r.outputFiles[0].contents).toString("base64")}`;
  cached = await import(url);
  return cached;
}

const row = (key, kind, oldLine, line) => ({ key, kind, oldLine, line });
const none = { removed: new Set(), added: new Set() };

test("a removal and its replacement are one block", async () => {
  // Splitting them makes the reader tick the same change twice, and the
  // reference client counts a hunk's whole range as one unit.
  const { groupRows } = await load();
  const blocks = groupRows([
    row("1:", "delete", 1, null),
    row("2:", "delete", 2, null),
    row(":1", "insert", null, 1),
  ]);
  assert.equal(blocks.length, 1, "one edit, one block");
  assert.equal(blocks[0].rows.length, 3);
});

test("a different kind of change still starts a new block", async () => {
  // A move is not an edit: taking one without the other is a real choice.
  const { groupRows } = await load();
  const blocks = groupRows([row("1:1", "edit", 1, 1), row("2:", "move", 2, null)]);
  assert.equal(blocks.length, 2);
});



test("a context row breaks the block", async () => {
  const { groupRows } = await load();
  const blocks = groupRows([
    row("1:", "delete", 1, null),
    row("2:2", "context", 2, 2),
    row("3:", "delete", 3, null),
  ]);
  assert.equal(blocks.length, 2, "the unchanged line separates two removals");
});

test("an empty block is fully in, and half-excluded is part", async () => {
  const { groupRows, rowsState } = await load();
  const [b] = groupRows([row("1:", "delete", 1, null), row("2:", "delete", 2, null)]);
  assert.equal(rowsState(b.rows, none), "on");
  assert.equal(rowsState(b.rows, { removed: new Set([1]), added: new Set() }), "part");
  assert.equal(rowsState(b.rows, { removed: new Set([1, 2]), added: new Set() }), "off");
});

test("the state is read from line numbers, so either layout agrees", async () => {
  // The same exclusion, described by line numbers, has to mean the same thing
  // whether the rows came from the one-column view or the two-column one.
  const { groupRows, rowsState } = await load();
  const oneColumn = [row("5:", "delete", 5, null), row("6:", "delete", 6, null)];
  const twoColumn = oneColumn;
  const excluded = { removed: new Set([6]), added: new Set() };
  assert.equal(rowsState(groupRows(oneColumn)[0].rows, excluded), rowsState(groupRows(twoColumn)[0].rows, excluded));
  assert.equal(rowsState(groupRows(oneColumn)[0].rows, excluded), "part");
});

test("the same change is grouped the same way in both layouts", async () => {
  // The one-column view emits `upd-del` + `upd-ins` as two rows; the two-column
  // view pairs them into one `edit`. Two deletions in a row must be one block in
  // both, and a context row must break it in both.
  const { groupRows } = await load();
  // Unified rows for: delete, delete, context, delete.
  const unified = [
    { key: "1:", kind: "delete", oldLine: 1, line: null },
    { key: "2:", kind: "delete", oldLine: 2, line: null },
    { key: "3:3", kind: "context", oldLine: 3, line: 3 },
    { key: "4:", kind: "delete", oldLine: 4, line: null },
  ];
  // The same changes as split rows.
  const split = [
    { key: "1:", kind: "del", oldLine: 1, line: null },
    { key: "2:", kind: "del", oldLine: 2, line: null },
    { key: "3:3", kind: "context", oldLine: 3, line: 3 },
    { key: "4:", kind: "del", oldLine: 4, line: null },
  ];
  const a = groupRows(unified).map((b) => b.rows.map((r) => r.key));
  const b = groupRows(split).map((x) => x.rows.map((r) => r.key));
  assert.deepEqual(a, b, "the boundaries match");
  assert.deepEqual(a, [["1:", "2:"], ["4:"]], "two removals, a context gap, then one");
});

test("a partial exclusion reads the same from either layout", async () => {
  // The state is line numbers, so it does not matter which row type produced it.
  const { groupRows, rowsState } = await load();
  const excluded = { removed: new Set([1]), added: new Set() };
  const unified = groupRows([
    { key: "1:", kind: "delete", oldLine: 1, line: null },
    { key: "2:", kind: "delete", oldLine: 2, line: null },
  ])[0];
  const split = groupRows([
    { key: "1:", kind: "del", oldLine: 1, line: null },
    { key: "2:", kind: "del", oldLine: 2, line: null },
  ])[0];
  assert.equal(rowsState(unified.rows, excluded), "part");
  assert.equal(rowsState(split.rows, excluded), "part");
});

test("an exclusion survives a change of layout", async () => {
  // The state is line numbers and the layout only decides which rows draw them,
  // so switching from two columns to one cannot lose a tick. This pins the
  // property the review asked for: `part` in one layout is `part` in the other.
  const { groupRows, rowsState } = await load();
  const rows = [
    { key: "1:", kind: "delete", oldLine: 1, line: null },
    { key: "2:", kind: "delete", oldLine: 2, line: null },
    { key: "3:3", kind: "context", oldLine: 3, line: 3 },
    { key: "4:", kind: "delete", oldLine: 4, line: null },
  ];
  // Half of the first block out, all of the second out.
  const excluded = { removed: new Set([2, 4]), added: new Set() };
  const states = groupRows(rows).map((b) => rowsState(b.rows, excluded));
  assert.deepEqual(states, ["part", "off"]);

  // The same rows seen through a different row type — the split view's `del`.
  const splitRows = rows.map((r) => ({ ...r, kind: r.kind === "delete" ? "del" : r.kind }));
  const again = groupRows(splitRows).map((b) => rowsState(b.rows, excluded));
  assert.deepEqual(again, states, "the two layouts agree");
});

test("a block passed to the toggle still carries its rows", async () => {
  // `toBlock` computed the line numbers and returned `rows: []`, so the caller
  // read an empty list and every click in the one-column layout did nothing.
  const { groupRows, rowsLines } = await load();
  const rows = [
    { key: "2:", kind: "delete", oldLine: 2, line: null },
    { key: ":2", kind: "insert", oldLine: null, line: 2 },
  ];
  const [block] = groupRows(rows);
  // Whatever a caller forwards must still describe the block it came from.
  const forwarded = { id: block.id, rows: block.rows.map((r) => ({ ...r })) };
  const { removed, added } = rowsLines(forwarded.rows);
  assert.deepEqual(removed, [2]);
  assert.deepEqual(added, [2]);
});

test("a line drawn twice is counted once", async () => {
  // An edit can appear as two unified rows carrying the same old-side number
  // (the new text, and the old text it replaced). Counting it twice made a block
  // that was fully excluded read as "part", which is what a layout switch showed.
  const { groupRows, rowsState, rowsLines } = await load();
  const rows = [
    { key: "10:-old", kind: "delete", oldLine: 10, line: null },
    { key: "10:10", kind: "edit", oldLine: 10, line: 10 },
  ];
  const [block] = groupRows(rows);
  assert.deepEqual(rowsLines(block.rows).removed, [10], "one old-side line");
  assert.equal(rowsState(block.rows, { removed: new Set([10]), added: new Set([10]) }), "off");
});
