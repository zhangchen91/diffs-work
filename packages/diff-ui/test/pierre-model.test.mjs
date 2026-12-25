/**
 * The two-column model: the regressions that broke it, pinned.
 *
 * Both bugs this file covers shipped and were reported by a reader looking at the page, which is
 * the worst place to find them — the model is a pure function and these cases cost nothing to run.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");

async function load() {
  const { build } = await import("esbuild");
  const result = await build({
    entryPoints: [path.join(ROOT, "packages/diff-ui/src/lib/pierre-model.ts")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node22",
    logLevel: "silent",
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString("base64")}`);
}

test("a deletion sorts where its replacement is, not by its old line number", async () => {
  // Reported on the Rust sample: a removed `if` at old line 3 sorted AFTER new line 10, so the
  // right column's numbers jumped 1,2,3,4,5,6,7,8,10,…,3. A deletion has no new-side number; it
  // belongs directly above the line that replaced it.
  const { alignSplitRows } = await load();
  const hunks = [
    {
      operation: "update",
      lines: [
        { kind: "ctx", oldNo: 1, newNo: 1, text: "fn main() {" },
        { kind: "ctx", oldNo: 2, newNo: 2, text: "  let n = 1;" },
        { kind: "del", oldNo: 3, newNo: null, text: "  if n == 0 {" },
        { kind: "ins", oldNo: null, newNo: 3, text: "  if n == 0 { return; }" },
        { kind: "ctx", oldNo: 4, newNo: 4, text: "  println!(\"x\");" },
        { kind: "ctx", oldNo: 10, newNo: 10, text: "}" },
      ],
    },
  ];
  const { rows } = alignSplitRows(hunks);
  const newNumbers = rows.map((r) => r.right?.line).filter((n) => n != null);
  for (let i = 1; i < newNumbers.length; i += 1) {
    assert.ok(newNumbers[i] >= newNumbers[i - 1], `new column went ${newNumbers[i - 1]} → ${newNumbers[i]}`);
  }
  // and the deletion sits above its replacement, not after it
  const delIndex = rows.findIndex((r) => r.type === "del" || (r.type === "edit" && r.left && r.right));
  const replacementIndex = rows.findIndex((r) => r.right?.line === 3);
  assert.ok(delIndex <= replacementIndex, "the deleted line comes before the line that replaced it");
});

test("an edit keeps its word marks on both sides", async () => {
  // Reported: the two-column view lost all inline highlighting. The marks were looked up under a
  // key derived from the line's numbers, and an `upd-ins` has no old number — so nothing matched.
  const { alignSplitRows, charMarks } = await load();
  const hunks = [
    {
      operation: "update",
      lines: [
        { kind: "upd-del", oldNo: 3, newNo: null, text: "  return 1.05;", segments: [{ op: "same", text: "  return " }, { op: "del", text: "1.05" }, { op: "same", text: ";" }] },
        { kind: "upd-ins", oldNo: null, newNo: 3, text: "  return 1.13;", segments: [{ op: "same", text: "  return " }, { op: "ins", text: "1.13" }, { op: "same", text: ";" }] },
      ],
    },
  ];
  const { rows } = alignSplitRows(hunks);
  const edit = rows.find((r) => r.type === "edit");
  assert.ok(edit, "the pair became one edited row");
  assert.ok(edit.left && edit.right, "both sides are present");

  // The marks resolve to the row by its line numbers, which is how the view looks them up.
  const byNew = rows.find((r) => r.right?.line === 3);
  const byOld = rows.find((r) => r.left?.line === 3);
  assert.equal(byNew?.key, byOld?.key, "both sides of the edit share one row key");

  const marks = charMarks(hunks[0].lines[1].segments);
  assert.equal(marks.new.length, 1);
  assert.equal(marks.new[0].start, "  return ".length);
  assert.equal(marks.new[0].length, 4);
});

test("an insertion hunk and a deletion hunk are never paired into an edit", async () => {
  // Two different operations are two different facts. Pairing them across hunks invented an edit
  // out of an unrelated removal and addition.
  const { alignSplitRows } = await load();
  const hunks = [
    { operation: "insert", lines: [{ kind: "ins", oldNo: null, newNo: 1, text: "A" }] },
    { operation: "delete", lines: [{ kind: "del", oldNo: 9, newNo: null, text: "Z" }] },
  ];
  const { rows } = alignSplitRows(hunks);
  assert.ok(rows.every((r) => r.type !== "edit"), "no row claims an edit");
  assert.equal(rows.filter((r) => r.type === "add").length, 1);
  assert.equal(rows.filter((r) => r.type === "del").length, 1);
});

test("a moved line is drawn once, with its origin", async () => {
  const { alignSplitRows, connectorGeometry } = await load();
  const hunks = [
    { operation: "move", lines: [{ kind: "move", oldNo: 2, newNo: 8, text: "  return {" }] },
    // The kernel repeats the same line as context inside the surrounding hunk.
    { operation: "update", lines: [{ kind: "ctx", oldNo: 2, newNo: 8, text: "  return {" }] },
  ];
  const { rows, connectors } = alignSplitRows(hunks);
  const at = rows.filter((r) => r.left?.line === 2 && r.right?.line === 8);
  assert.equal(at.length, 1, "one row for one line, not two");
  assert.equal(at[0].type, "move", "the move row wins: it carries the connector");
  assert.equal(connectors.length, 1);
  const geo = connectorGeometry(rows, connectors);
  assert.equal(geo.length, 1, "the connector has geometry to draw");
});
test("inlined body re-paired as edits is still detected after a direction swap", async () => {
  const { alignSplitRows } = await load();
  const hunks = [
    { operation: "update", lines: [
      { kind: "del", oldNo: 20, newNo: null, text: "function helper() {" },
      { kind: "del", oldNo: 21, newNo: null, text: "  let total = 0;" },
      { kind: "upd-del", oldNo: 22, newNo: null, text: "  return total;" },
      { kind: "upd-ins", oldNo: null, newNo: 6, text: "  return total;" },
    ]},
    { operation: "insert", lines: [
      { kind: "ins", oldNo: null, newNo: 5, text: "  let total = 0;" },
    ]},
  ];
  const { rows } = alignSplitRows(hunks);
  assert.ok(rows.filter((r) => r.type === "inlined").length >= 2, "both body lines are inlined");
});
