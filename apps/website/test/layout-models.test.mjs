/**
 * The layout models behind the Word and slide two-pane views.
 *
 * Both views put two documents level, and both were reported broken in the same way: the switch
 * existed, but what it changed was the change list, not the document. The rendering lives in
 * React, but the decision — which paragraph sits on which row, and which slide pairs with which —
 * is a pure function, and that is what these cases pin. Geometry is checked in
 * `scripts/check-layout-switch.mjs` against a real browser; this is the logic it rests on.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const { alignParagraphs } = await import(path.join(HERE, "../.test/layout.mjs"));

/** A revision shaped exactly as `opc_diff` reports one. */
const del = (oldIndex, extra = {}) => ({ kind: "delete", oldIndex, old: `p${oldIndex}`, ...extra });
const ins = (newIndex, extra = {}) => ({ kind: "insert", newIndex, new: `p${newIndex}`, ...extra });

test("an unchanged pair puts the two documents on the same rows, in order", () => {
  const rows = alignParagraphs(3, 3, []);
  assert.equal(rows.length, 3);
  for (let i = 0; i < 3; i += 1) {
    assert.equal(rows[i].oldIndex, i, `row ${i} old side`);
    assert.equal(rows[i].newIndex, i, `row ${i} new side`);
    assert.equal(rows[i].kind, "same");
  }
});

test("a paired delete and insert share one row, so the clause and what it became sit level", () => {
  // "p1 became P1": the kernel reports both halves with `paired: true`
  const changes = [del(1, { paired: true }), ins(1, { paired: true, segments: [{ op: "same", text: "P" }] })];
  const rows = alignParagraphs(2, 2, changes);
  const pair = rows.find((r) => r.oldIndex === 1);
  assert.ok(pair, "the old paragraph has a row");
  assert.equal(pair.newIndex, 1, "and the new paragraph is on that same row");
  assert.deepEqual(pair.segments, [{ op: "same", text: "P" }], "with the revision's word marks");
});

test("an unmatched delete keeps a row of its own and leaves the right side empty", () => {
  const rows = alignParagraphs(3, 2, [del(1)]);
  const gone = rows.find((r) => r.oldIndex === 1);
  assert.ok(gone);
  assert.equal(gone.newIndex, undefined, "nothing on the new side");
  assert.equal(gone.kind, "delete");
});

test("an unmatched insert keeps a row of its own and leaves the left side empty", () => {
  const rows = alignParagraphs(2, 3, [ins(1)]);
  const added = rows.find((r) => r.newIndex === 1);
  assert.ok(added);
  assert.equal(added.oldIndex, undefined);
});

test("neither side's index ever runs backwards down the rows", () => {
  // the contract that makes a two-column read trustworthy: a row may hold a line from each side,
  // but never one that comes before a line already shown on its own side
  const changes = [del(0), ins(0), del(2, { paired: true }), ins(1, { paired: true }), { kind: "move", oldIndex: 3, newIndex: 2 }];
  const rows = alignParagraphs(5, 4, changes);
  let lastOld = -1;
  let lastNew = -1;
  for (const r of rows) {
    if (r.oldIndex !== undefined) {
      assert.ok(r.oldIndex > lastOld, `old went ${lastOld} → ${r.oldIndex}`);
      lastOld = r.oldIndex;
    }
    if (r.newIndex !== undefined) {
      assert.ok(r.newIndex > lastNew, `new went ${lastNew} → ${r.newIndex}`);
      lastNew = r.newIndex;
    }
  }
});

test("every paragraph of both documents appears exactly once", () => {
  const changes = [del(1), ins(2), ins(3), del(4, { paired: true }), ins(4, { paired: true })];
  const rows = alignParagraphs(5, 6, changes);
  const olds = rows.map((r) => r.oldIndex).filter((n) => n !== undefined);
  const news = rows.map((r) => r.newIndex).filter((n) => n !== undefined);
  assert.deepEqual(olds, [0, 1, 2, 3, 4], "each old paragraph once, in order");
  assert.equal(new Set(news).size, news.length, "no new paragraph drawn twice");
  for (let i = 0; i < 6; i += 1) assert.ok(news.includes(i), `new paragraph ${i} is on some row`);
});

test("a move is carried by the row it moved to, not lost", () => {
  const rows = alignParagraphs(3, 3, [{ kind: "move", oldIndex: 2, newIndex: 0 }]);
  const moved = rows.find((r) => r.newIndex === 0);
  assert.ok(moved);
  assert.equal(moved.kind, "move", "the row is marked as a move");
});

test("an empty document on one side still yields the other side's rows", () => {
  const rows = alignParagraphs(0, 2, [ins(0), ins(1)]);
  assert.equal(rows.length, 2);
  for (const r of rows) assert.equal(r.oldIndex, undefined);
});

test("the Word sample's real revisions align the two contracts line for line", () => {
  // Exactly what `opc_diff` returns for the built-in Word sample: a revised payment term, a
  // deleted paragraph, an added one, and a clause moved from the end to the second paragraph.
  // The moved clause is the hard case — it sits at a different row on each side, and treating it
  // as an ordinary pair shifted every later row of the new column by one.
  const changes = [
    del(3, { paired: true }),
    del(4),
    ins(4, { paired: true }),
    ins(5),
    { kind: "move", oldIndex: 5, newIndex: 1 },
  ];
  const rows = alignParagraphs(6, 6, changes).map((r) => [r.oldIndex ?? null, r.newIndex ?? null, r.kind]);
  assert.deepEqual(rows, [
    [0, 0, "same"],   // 采购合同（样例）
    [null, 1, "move"], // 争议… arrived here from the end
    [1, 2, "same"],   // 标的
    [2, 3, "same"],   // 价款
    [3, 4, "modify"], // 交付：30 日 → 45 日
    [4, null, "delete"], // 验收…
    [5, null, "move"], // 争议… left here
    [null, 5, "insert"], // 保密…
  ]);
});
