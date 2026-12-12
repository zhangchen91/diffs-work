/**
 * GitHub → our pipeline. GitHub's JSON is ONLY used to find files and the two raw revisions;
 * the diff itself is always computed by our own kernel from the upstream before/after texts.
 * Website /hub and the browser plugin both use this function, so there is one rendering path.
 */
import type { RustEngine } from "@diffs/engine-bundle";
import { alignSplitRows, charMarks, wordDiffMarks, type CharMark } from "./pierre-model";
import { toUnifiedRows, type UnifiedRow } from "../views/unified-code";

/** sem_diff already returns hunks in the shared row model's shape — no second dialect. */
export function hubRows(engine: RustEngine, beforeText: string, afterText: string, filename: string): UnifiedRow[] {
  const result = engine.call<{
    hunks?: Array<{
      operation: "insert" | "delete" | "update" | "move" | "reformatted" | "renamed";
      lines: Array<{
        kind: "ctx" | "del" | "ins" | "upd-del" | "upd-ins" | "move";
        oldNo: number | null;
        newNo: number | null;
        text: string;
        segments?: Array<{ op: "same" | "ins" | "del"; text: string }> | null;
      }>;
    }>;
  }>({ cmd: "sem_diff", a: beforeText, b: afterText, filename });
  const hunks = result.hunks ?? [];
  const { rows, connectors } = alignSplitRows(hunks);
  const oldMarks = new Map<string, CharMark[]>();
  const newMarks = new Map<string, CharMark[]>();
  const rowForNew = new Map<number, string>();
  const rowForOld = new Map<number, string>();
  for (const r of rows) {
    if (r.right) rowForNew.set(r.right.line, r.key);
    if (r.left) rowForOld.set(r.left.line, r.key);
  }
  for (const h of hunks) {
    for (const l of h.lines) {
      if (!l.segments) continue;
      const marks = charMarks(l.segments);
      if (l.newNo != null && rowForNew.has(l.newNo) && marks.new.length) newMarks.set(rowForNew.get(l.newNo)!, marks.new);
      if (l.oldNo != null && rowForOld.has(l.oldNo) && marks.old.length) oldMarks.set(rowForOld.get(l.oldNo)!, marks.old);
    }
  }
  for (const r of rows) {
    if (r.markFrom != null && r.right) {
      const w = wordDiffMarks(r.markFrom, r.right.text);
      if (w.new.length) newMarks.set(r.key, w.new);
    }
    if (r.replacedBy != null && r.left) {
      const w = wordDiffMarks(r.left.text, r.replacedBy);
      if (w.old.length) oldMarks.set(r.key, w.old);
    }
    if ((r.type === "edit" || r.type === "move-edit" || r.type === "renamed") && r.left && r.right) {
      const w = wordDiffMarks(r.left.text, r.right.text);
      if (w.old.length && !oldMarks.has(r.key)) oldMarks.set(r.key, w.old);
      if (w.new.length && !newMarks.has(r.key)) newMarks.set(r.key, w.new);
    }
  }
  return toUnifiedRows(rows, connectors, newMarks, oldMarks);
}
