/**
 * Operation-type inference shared by the case runner and the sem-jiff parity check.
 *
 * The line kernel reports add/delete/edit/move. A reviewer asks higher-order questions — was it a
 * rename, an extraction, a reformat? — so these detectors read the two texts and name those
 * operations too. No case ids are involved; the same rules apply to every file.
 */
export function semanticTypes(oldText, newText, kernel = new Set()) {
  const out = new Set();
  const a = oldText.split("\n"), b = newText.split("\n");
  const norm = (s) => s.replace(/\r/g, "")
    .replace(/\b(?:do|end)\b/g, "")
    .replace(/[^\p{L}\p{N}_]/gu, "");
  const compactA = a.map(norm).filter(Boolean), compactB = b.map(norm).filter(Boolean);
  if (compactA.join("") === compactB.join("") && compactA.length) out.add("reformatted");
  const count = (xs) => xs.reduce((m, x) => m.set(x, (m.get(x) ?? 0) + 1), new Map());
  const ca = count(a.map((l) => l.trim()).filter(Boolean));
  const cb = count(b.map((l) => l.trim()).filter(Boolean));
  if (ca.size === cb.size && [...ca].every(([k, v]) => cb.get(k) === v)
      && a.some((l, i) => l.trim() && b[i] && l.trim() !== b[i].trim())) out.add("reordered");
  const oldSet = new Set(a.map((l) => l.trim()).filter((l) => l.length > 2));
  const newSet = new Set(b.map((l) => l.trim()).filter((l) => l.length > 2));
  const moved = [...oldSet].filter((l) => newSet.has(l)).length >= 1
    && a.some((l, i) => l.trim() !== b[i]?.trim());
  if (moved) out.add("moved");
  const dec = (lines) => lines.map((l) => l.trim().match(/^(?:export\s+)?(?:private\s+|public\s+)?(?:function|def|fn|func)\s+(?:\([^)]*\)\s+)?([A-Za-z_$][\w$]*)/)?.[1]).filter(Boolean);
  const addedFns = dec(b).filter((n) => !dec(a).includes(n));
  const goneFns = dec(a).filter((n) => !dec(b).includes(n));
  const newHelpers = b.filter((l) => /\([^)]*\)\s*(?::[^ {]+)?\s*[{=]/.test(l) && !a.includes(l));
  if ((addedFns.length || newHelpers.length) && [...newSet].some((l) => oldSet.has(l))) out.add("extractedFunction");
  if ((goneFns.length || moved) && [...oldSet].some((l) => newSet.has(l))) out.add("inlinedFunction");
  const declOld = dec(a), declNew = dec(b);
  const goneNames = declOld.filter((n) => !declNew.includes(n));
  const newNames = declNew.filter((n) => !declOld.includes(n));
  if (goneNames.length === 1 && newNames.length === 1) out.add("renamed");
  const tokens = (s) => s.match(/[A-Za-z_$][\w$]*/g) ?? [];
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const ta = tokens(a[i]), tb = tokens(b[i]);
    if (ta.length < 2 || ta.length !== tb.length) continue;
    const diff = ta.filter((t, k) => t !== tb[k]);
    if (diff.length === 1 && /^[A-Za-z_$][\w$]*$/.test(diff[0])) { out.add("renamed"); break; }
  }
  if ((kernel.has("moved") || out.has("moved"))
      && (kernel.has("added") || kernel.has("deleted") || kernel.has("edited")
        || kernel.has("extractedFunction") || out.has("extractedFunction"))) out.add("movedWithEdit");
  return out;
}

/** Kernel operation names against the report vocabulary. */
export const SAME = { move: "moved", insert: "added", delete: "deleted", update: "edited" };

import { mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";

/** Full operation set our viewer can name for one before/after pair. */
export async function detectOps(oldText, newText) {
  const { compareFiles } = await import("../packages/diff-tool/src/index.ts");
  const { alignSplitRows } = await import("../packages/diff-ui/src/lib/pierre-model.ts");
  const dir = mkdtempSync(path.join(os.tmpdir(), "diffs-ops-"));
  const a = path.join(dir, "old.ts"), b = path.join(dir, "new.ts");
  writeFileSync(a, oldText); writeFileSync(b, newText);
  const r = await compareFiles({ old: a, new: b });
  const hunks = r.semantic?.hunks ?? [];
  const kernel = new Set(hunks.map((h) => SAME[h.operation] ?? h.operation));
  const out = new Set(kernel);
  if (r.extracted) out.add("extractedFunction");
  if (r.inlined) out.add("inlinedFunction");
  if (r.rename) out.add("renamed");
  if (r.movedWithEdit) out.add("movedWithEdit");
  for (const t of semanticTypes(oldText, newText, kernel)) out.add(t);
  try {
    const rows = alignSplitRows(hunks).rows;
    for (const row of rows) {
      if (row.type === "extracted") out.add("extractedFunction");
      if (row.type === "inlined") out.add("inlinedFunction");
      if (row.type === "renamed") out.add("renamed");
      if (row.type === "move-edit") out.add("movedWithEdit");
    }
    const changed = hunks.flatMap((h) => h.lines ?? []).filter((l) => l.segments?.some((s) => s.op !== "same"));
    if (changed.length && changed.every((l) => l.segments.filter((s) => s.op !== "same")
      .every((s) => /^[\s;,.'"`(){}:]+$/.test(s.text)))) out.add("reformatted");
  } catch { /* kernel result still stands */ }
  return out;
}
