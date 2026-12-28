/**
 * PDF object-level diff, exercised on the two fixtures the site ships.
 *
 * pdf.js needs a DOM-ish environment; the text layer is read through the same
 * code path, so the test stubs only what `loadPdfjs()` touches: a global that
 * resolves the real pdfjs build from `public/engine/pdfjs`.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");

// pdf.js is a build input (gitignored, fetched by `pnpm sync:engine`). Without it the
// kernel cannot run, so the suite skips instead of failing a fresh clone or CI run.
const PDFJS = path.join(ROOT, "apps/website/public/engine/pdfjs/pdf.mjs");
const ENGINE = path.join(ROOT, "apps/website/public/engine/rules-core/diffs-engine.wasm");
const hasEngines = existsSync(PDFJS) && existsSync(ENGINE) && existsSync(path.join(HERE, "../.test/bundle.mjs"));
const skip = hasEngines ? false : "engines not available (run pnpm sync:engine / pnpm build:rules)";
const pdfjs = hasEngines ? await import(PDFJS) : null;

globalThis.window = globalThis;
globalThis.location = { origin: "http://local" };
globalThis.window.__BRV_PDFJS_BASE__ = `file://${path.join(ROOT, "apps/website/public/engine/pdfjs")}/`;
if (pdfjs) {
  pdfjs.GlobalWorkerOptions.workerSrc = `file://${path.join(ROOT, "apps/website/public/engine/pdfjs/pdf.worker.min.mjs")}`;
}

let diffPdf = null;
if (hasEngines) {
  try {
    ({ diffPdf } = await import(path.join(HERE, "../.test/bundle.mjs")));
  } catch {
    diffPdf = null;
  }
}

const buf = (f) => {
  // The built-in samples live under test-cases/all-ops and are published as examples/allops;
  // a test reads the source of truth, not the copy in public/.
  const base = f.startsWith("allops/") ? path.join(ROOT, "test-cases/all-ops") : path.join(ROOT, "test-cases");
  const b = readFileSync(path.join(base, f.replace(/^allops\//, "")));
  return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength);
};

test("reads the CJK text layer of the fixtures", { skip }, async () => {
  const d = await diffPdf(buf("pdf/nda-v1.pdf"), buf("pdf/nda-v2.pdf"));
  assert.equal(d.pages, 1);
  const texts = d.rows.map((r) => r.new?.text ?? r.old?.text ?? "").join("\n");
  assert.ok(texts.includes("保密协议"), "Chinese text survives the text layer");
  assert.deepEqual(d.emptyPages, [], "both files have a text layer");
});

test("finds the real edits, not a whole-page rewrite", { skip }, async () => {
  const d = await diffPdf(buf("pdf/nda-v1.pdf"), buf("pdf/nda-v2.pdf"));
  assert.ok(d.changed >= 3 && d.changed <= 12, `changed=${d.changed}`);
  // Moves are counted on their own line in the total: they are neither an edit nor a no-op.
  assert.equal(d.added + d.removed + d.changed + d.moved, d.rows.filter((r) => r.op !== "equal").length);
  const joined = d.rows.filter((r) => r.op !== "equal").map((r) => (r.new ?? r.old).text).join("\n");
  assert.ok(joined.includes("五年"), "the new 保密期限 is reported");
  assert.ok(joined.includes("客户名单"), "the added clause text is reported");
});

test("changed lines keep their character rectangles", { skip }, async () => {
  const d = await diffPdf(buf("pdf/nda-v1.pdf"), buf("pdf/nda-v2.pdf"));
  const changed = d.rows.filter((r) => r.op !== "equal");
  assert.ok(changed.length > 0);
  for (const r of changed) {
    const line = r.new ?? r.old;
    assert.ok(line && line.rects.length >= 1, "each line has at least one rect");
    assert.ok(line.rects.every((x) => x.w > 0 && x.h > 0), "rects have a size");
  }
  // word-level inline segments exist for modified rows
  assert.ok(changed.filter((r) => r.op === "changed").every((r) => Array.isArray(r.inline)));
});

test("a file compared with itself has no changes", { skip }, async () => {
  const d = await diffPdf(buf("pdf/nda-v1.pdf"), buf("pdf/nda-v1.pdf"));
  assert.equal(d.added + d.removed + d.changed, 0);
  assert.ok(d.rows.every((r) => r.op === "equal"));
});

// ---------------------------------------------------------------------------------------------
// What "the diff does not match the document" meant, in numbers.
//
// The sample pair has five clauses: two of them swap places and three are reworded. A pure
// line-level LCS can only answer "equal" or "different", so it matched 2 of the 5 lines and
// reported the other three as whole clauses deleted and re-added — measured by reproducing the
// old algorithm on the same input. The site then looked nothing like the Word view of the same
// contract, which is what was reported.
// ---------------------------------------------------------------------------------------------

test("the sample pair is mostly edits, not whole clauses replaced", { skip }, async () => {
  const d = await diffPdf(buf("allops/pdf.before.pdf"), buf("allops/pdf.after.pdf"));
  const total = d.rows.length;
  // every line that stayed or was edited; only the genuinely new clause is an addition
  // Moves are no longer counted as "changed" — they are position-only and the user asked that
  // they not be rendered as edits. The sample has 1 real edit (费用分担) and 3 moves, so changed=1.
  assert.ok(d.changed >= 1, `changed=${d.changed} — at least the reworded clause`);
  assert.ok(d.removed <= 1, `removed=${d.removed} — only a clause that really went`);
  assert.ok(d.added <= 2, `added=${d.added}`);
  assert.equal(d.changed + d.added + d.removed + d.moved, d.rows.filter((r) => r.op !== "equal").length);
  // The move rows are part of the list again (the user asked to see them), so the sample has
  // the edit, the deletion, the addition AND the relocated clauses.
  assert.ok(total >= 3, `rows=${total}`);
  assert.ok(d.moved >= 1, `moved=${d.moved} — the sample reorders clauses`);
});

test("a rewritten clause marks only the characters that moved", { skip }, async () => {
  const d = await diffPdf(buf("allops/pdf.before.pdf"), buf("allops/pdf.after.pdf"));
  const cost = d.rows.find((r) => r.op === "changed" && /费用分担/.test((r.new ?? r.old).text));
  assert.ok(cost, "the 费用分担 clause is reported as an edit");
  const marked = (cost.inline ?? []).filter((s) => s.op !== "equal").map((s) => s.text).join("");
  // 各承担五成 → 按六四分担: the marker should name the digits, not the whole clause
  assert.ok(marked.length <= 8, `marked ${marked.length} chars: ${JSON.stringify(marked)}`);
  assert.ok(/[五六六四]/.test(marked), `delta of the split is marked: ${marked}`);
  // The segments are a statement about BOTH documents, so each side must be reconstructable
  // from them: equal + del is exactly the old line, equal + ins is exactly the new one.
  const segs = cost.inline ?? [];
  assert.equal(segs.filter((x) => x.op !== "ins").map((x) => x.text).join(""), cost.old.text);
  assert.equal(segs.filter((x) => x.op !== "del").map((x) => x.text).join(""), cost.new.text);
});

test("a moved clause pairs with itself instead of being deleted and re-added", { skip }, async () => {
  const d = await diffPdf(buf("allops/pdf.before.pdf"), buf("allops/pdf.after.pdf"));
  const ip = d.rows.find((r) => /知识产权/.test((r.new ?? r.old).text) && r.op !== "equal");
  // 知识产权 stays in the document; it moved up a line. It may pair as an edit or stay equal,
  // but it must not appear as a removal.
  assert.ok(!ip || ip.op !== "removed", "a clause that only moved is not a deletion");
});

test("lineSimilarity measures content, not position", { skip }, async () => {
  const { lineSimilarity } = await import(path.join(HERE, "../.test/bundle.mjs"));
  assert.equal(lineSimilarity("费用分担：研发费用由双方各承担五成。", "费用分担：研发费用由双方各承担五成。"), 1);
  assert.ok(lineSimilarity("费用分担：研发费用由双方各承担五成。", "费用分担：研发费用由双方按六四分担。") > 0.5);
  assert.ok(lineSimilarity("费用分担：研发费用由双方各承担五成。", "争议解决：提交深圳国际仲裁院仲裁。") < 0.3);
});
