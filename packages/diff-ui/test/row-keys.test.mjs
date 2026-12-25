/**
 * Row keys are the selection's keys.
 *
 * They used to be four shapes — `${o}:${n}:da`, `e${o}:${n}`, `m${o}:${n}`,
 * `c${o}:${n}` — with `-` for an absent side, while everything else used
 * `${o}:${n}` with an empty string. The desktop translated between them at two
 * call sites and forgot a third, so the tick did nothing in the default layout.
 * Now there is one shape.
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
    entryPoints: [path.join(ROOT, "packages/diff-ui/src/lib/pierre-model.ts")],
    bundle: true, write: false, format: "esm", platform: "node", target: "node22", logLevel: "silent",
  });
  const url = `data:text/javascript;base64,${Buffer.from(r.outputFiles[0].contents).toString("base64")}`;
  cached = await import(url);
  return cached;
}

const eq = (o, n, t) => ({ kind: "ctx", oldNo: o, newNo: n, text: t });
const del = (o, t) => ({ kind: "del", oldNo: o, newNo: null, text: t });
const ins = (n, t) => ({ kind: "ins", oldNo: null, newNo: n, text: t });
const hunk = (lines) => [{ operation: "update", lines }];

test("a context row is keyed by its pair", async () => {
  const { alignSplitRows } = await load();
  const rows = alignSplitRows(hunk([eq(5, 7, "same")]));
  assert.equal(rows.rows[0].key, "5:7");
});

test("an absent side is an empty string, not a dash", async () => {
  // The selection uses "" for an absent side; a dash made every ticked removal
  // look unticked.
  const { alignSplitRows } = await load();
  const rows = alignSplitRows(hunk([del(3, "gone"), ins(3, "new")]));
  const keys = rows.rows.map((r) => r.key);
  // A removal and an addition are their own rows, each keyed with an empty side.
  assert.ok(keys.includes("3:"), `the removal is 3:, got ${JSON.stringify(keys)}`);
  assert.ok(keys.includes(":3"), `the addition is :3, got ${JSON.stringify(keys)}`);
});

test("every row key has exactly one colon", async () => {
  // The shape the rest of the app assumes; anything else is a key that will
  // never match a selection.
  const { alignSplitRows } = await load();
  const rows = alignSplitRows(
    hunk([eq(1, 1, "a"), { kind: "move", oldNo: 2, newNo: 9, text: "b" }, del(3, "c"), ins(3, "d")]),
  );
  for (const r of rows.rows) {
    assert.equal(r.key.split(":").length, 2, `${r.key} is ${r.type}`);
  }
});

test("keys are unique", async () => {
  const { alignSplitRows } = await load();
  const rows = alignSplitRows(hunk([eq(1, 1, "a"), del(2, "b"), ins(2, "c"), eq(3, 3, "d")]));
  const keys = rows.rows.map((r) => r.key);
  assert.equal(new Set(keys).size, keys.length);
});

test("an edit pair is one row, so the selection's key must be the pair's", async () => {
  // The engine emits an edit as `upd-del` + `upd-ins`. `alignSplitRows` pairs
  // them into one row keyed "2:2"; a selection built from the flat line list got
  // "2:" and ":2" for the same edit, so no tick ever matched a row.
  const { alignSplitRows } = await load();
  const rows = alignSplitRows([
    {
      operation: "update",
      lines: [
        { kind: "ctx", oldNo: 1, newNo: 1, text: "a" },
        { kind: "upd-del", oldNo: 2, newNo: null, text: "old" },
        { kind: "upd-ins", oldNo: null, newNo: 2, text: "new" },
        { kind: "ctx", oldNo: 3, newNo: 3, text: "c" },
      ],
    },
  ]).rows;
  const changed = rows.filter((r) => r.type !== "context");
  assert.equal(changed.length, 1, "one row for one edit");
  assert.equal(changed[0].key, "2:2", "keyed by both sides");
});

test("rows of one hunk share a block number, and separate hunks do not", async () => {
  // The block tick covers a whole change block, so a row has to say which block
  // it belongs to. Two hunks means two blocks even when the rows look alike.
  const { alignSplitRows } = await load();
  const { rows } = alignSplitRows([
    { operation: "update", lines: [del(1, "a"), ins(1, "A"), eq(2, 2, "s")] },
    { operation: "update", lines: [eq(10, 10, "t"), del(11, "b"), ins(11, "B")] },
  ]);
  const blocks = new Set(rows.filter((r) => r.type !== "context").map((r) => r.hunk));
  assert.equal(blocks.size, 2, `two blocks, got ${[...blocks]}`);
  for (const r of rows) assert.equal(typeof r.hunk, "number", `${r.key} has no block`);
});
