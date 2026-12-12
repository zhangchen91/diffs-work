import * as React from "react";
import { cn } from "../lib/cn";
import { MARK_TONE } from "../lib/revision-tone";

/**
 * Word, two columns: the old document on the left and the new one on the right, **row-aligned**.
 *
 * The first version printed both paragraph lists independently, one under the other. Two columns
 * of a contract that drifted out of step — one paragraph added on the right pushed every later
 * line of the right column down — so the reviewer could no longer see "this clause became that
 * clause"; the reader's eye had to re-find the pair on every row.
 *
 * The rows are built from the kernel's own pairing instead: a delete and an insert the kernel
 * marked `paired` are one row whose two halves sit level.
 */
interface Change {
  kind: string;
  old?: string;
  new?: string;
  oldIndex?: number;
  newIndex?: number;
  paired?: boolean;
  segments?: Array<{ op: "same" | "ins" | "del"; text: string }>;
}

export interface SplitRow {
  key: string;
  /** paragraph index on the old side, when this row has one */
  oldIndex?: number;
  /** paragraph index on the new side, when this row has one */
  newIndex?: number;
  /** one of the ops, for the row background */
  kind: "same" | "insert" | "delete" | "modify" | "move";
  segments?: Change["segments"];
}

/**
 * Pair the old and new paragraph lists into rows that read straight across.
 *
 * Order is preserved on both sides: a row may hold a line from each side, but never a line that
 * comes before one already shown on its own side. That is the same contract the code split view
 * keeps, and the reason it can be trusted is that the numbers never run backwards.
 */
export function alignParagraphs(
  oldCount: number,
  newCount: number,
  changes: Change[],
): SplitRow[] {
  /**
   * An old paragraph index → the new paragraph index it became.
   *
   * The kernel reports a revised paragraph as a delete (with `oldIndex`) and an insert (with
   * `newIndex`), both flagged `paired`, emitted in document order. That is what makes them one
   * edit rather than an unrelated removal and addition, and it is the only thing that lets the
   * two columns put a clause and the clause that replaced it on the same row.
   */
  const became = new Map<number, number>();
  const dels = changes.filter((c) => c.kind === "delete" && c.paired && typeof c.oldIndex === "number");
  const inss = changes.filter((c) => c.kind === "insert" && c.paired && typeof c.newIndex === "number");
  for (let i = 0; i < Math.min(dels.length, inss.length); i++) {
    became.set(dels[i].oldIndex as number, inss[i].newIndex as number);
  }
  /** an old index → the new index it occupies when the kernel did not pair it (edit / move) */
  const editAt = new Map<number, number>();
  for (const c of changes) {
    if (c.kind === "insert" || c.kind === "delete" || c.kind === "move") continue;
    if (typeof c.oldIndex === "number" && typeof c.newIndex === "number") editAt.set(c.oldIndex, c.newIndex);
  }
  /** old index → the new index a `move` revision took it to, and the reverse. */
  const moveFrom = new Map<number, number>();
  const moveTo = new Set<number>();
  for (const c of changes) {
    if (c.kind !== "move") continue;
    if (typeof c.oldIndex === "number" && typeof c.newIndex === "number") moveFrom.set(c.oldIndex, c.newIndex);
    if (typeof c.newIndex === "number") moveTo.add(c.newIndex);
  }
  const revisionOf = (newIndex: number) => changes.find((c) => c.newIndex === newIndex && c.kind !== "delete");
  const deleted = new Set(changes.filter((c) => c.kind === "delete").map((c) => c.oldIndex));
  const inserted = new Set(changes.filter((c) => c.kind === "insert").map((c) => c.newIndex));

  /**
   * One pass over both documents with two pointers.
   *
   * The previous version emitted a row for the old side and then, separately, for the new side,
   * which duplicated paragraphs and let a pair's two halves land on different rows. Each
   * iteration here consumes at least one line from each side or from the side that has extras,
   * so every paragraph appears exactly once and neither index can run backwards.
   */
  const rows: SplitRow[] = [];
  let o = 0;
  let n = 0;
  const guard = oldCount + newCount + changes.length + 4;
  let steps = 0;

  /**
   * One pass with two pointers. The old line at `o` and the new line at `n` sit on the same row
   * unless something on one side intervenes:
   *
   * - `o` became `n` → one row carrying both, marked with the revision;
   * - `o` became a line further down the new side, or `o` was removed → an old-only row;
   * - `n` is an addition → a new-only row;
   * - otherwise → an unchanged pair.
   *
   * Nothing else interrupts the pairing, which is the property the earlier attempt broke: it let
   * every ordinary line through the "removed" branch, so `o` and `n` advanced separately and each
   * paragraph came out twice.
   */
  while ((o < oldCount || n < newCount) && steps++ < (guard as number)) {
    if (o >= oldCount) {
      const rev = revisionOf(n);
      rows.push({ key: `n-${n}`, newIndex: n, kind: rev ? (rev.kind as SplitRow["kind"]) : inserted.has(n) ? "insert" : "same", segments: rev?.segments });
      n += 1;
      continue;
    }
    if (n >= newCount) {
      rows.push({ key: `o-${o}`, oldIndex: o, kind: deleted.has(o) ? "delete" : "same" });
      o += 1;
      continue;
    }

    // A move is its own thing: the paragraph lives at one place on each side, and those two
    // places are generally NOT the same row — the kernel reports `from`/`to` and the text is
    // unchanged. Handled here so it cannot be mistaken for an ordinary pair and drag the rest of
    // the document out of step (which is what happened: one moved clause shifted every later row
    // by one on the new side).
    const moved = moveFrom.get(o);
    if (moved !== undefined) {
      rows.push({ key: `o-${o}`, oldIndex: o, kind: "move" });
      o += 1;
      continue;
    }
    if (moveTo.has(n)) {
      rows.push({ key: `n-${n}`, newIndex: n, kind: "move" });
      n += 1;
      continue;
    }

    const target = became.get(o) ?? editAt.get(o);
    if (target === n) {
      // the kernel reports a revised paragraph as a delete plus an insert; on one row that is a
      // modification, and the insert carries the word marks
      const rev = revisionOf(n);
      rows.push({ key: `p-${o}-${n}`, oldIndex: o, newIndex: n, kind: became.has(o) ? "modify" : rev ? (rev.kind as SplitRow["kind"]) : "same", segments: rev?.segments });
      o += 1;
      n += 1;
      continue;
    }
    // this old line does not continue here: either it moved further down, or it was removed
    if ((target !== undefined && target > n) || deleted.has(o)) {
      rows.push({ key: `o-${o}`, oldIndex: o, kind: deleted.has(o) ? "delete" : "same" });
      o += 1;
      continue;
    }
    // a line the kernel added, with no old side on this row
    if (inserted.has(n)) {
      const rev = revisionOf(n);
      rows.push({ key: `n-${n}`, newIndex: n, kind: rev ? (rev.kind as SplitRow["kind"]) : "insert", segments: rev?.segments });
      n += 1;
      continue;
    }
    // unchanged
    const rev = revisionOf(n);
    rows.push({ key: `p-${o}-${n}`, oldIndex: o, newIndex: n, kind: rev ? (rev.kind as SplitRow["kind"]) : "same", segments: rev?.segments });
    o += 1;
    n += 1;
  }
  return rows;
}

const ROW_TONE: Record<SplitRow["kind"], string> = {
  same: "",
  insert: "bg-emerald-500/[0.10]",
  delete: "bg-red-500/[0.10]",
  modify: "bg-amber-500/[0.10]",
  move: "bg-violet-500/[0.10]",
};
const SIDE_TONE = {
  insert: "bg-emerald-500/[0.16] text-emerald-800",
  delete: "bg-red-500/[0.14] text-red-800 line-through decoration-red-400/60",
  move: "bg-violet-500/[0.16] text-violet-800",
};
const BLANK = "bg-slate-50/60";

export function DocxSplitView({
  before,
  after,
  changes,
}: {
  before: string[];
  after: string[];
} & { changes: Change[] }): React.ReactElement {
  const rows = React.useMemo(() => alignParagraphs(before.length, after.length, changes), [before.length, after.length, changes]);

  const segs = (list: Change["segments"], want: "ins" | "del", fallback: string) =>
    list?.length ? (
      <>
        {list.map((s, i) =>
          s.op === want ? (
            <span key={i} className={want === "ins" ? MARK_TONE.ins : MARK_TONE.del}>{s.text}</span>
          ) : s.op === "same" ? (
            <span key={i}>{s.text}</span>
          ) : null,
        )}
      </>
    ) : (
      <>{fallback}</>
    );

  return (
    <div className="text-[13.5px] leading-relaxed" style={{ color: "#1f2328" }} data-testid="docx-split-rows" data-rows={rows.length}>
      <div className="grid grid-cols-2 gap-px bg-slate-100">
        {rows.map((r) => {
          const leftText = r.oldIndex !== undefined ? before[r.oldIndex] ?? "" : "";
          const rightText = r.newIndex !== undefined ? after[r.newIndex] ?? "" : "";
          const tone = ROW_TONE[r.kind];
          return (
            <React.Fragment key={r.key}>
              <div
                data-testid="split-left"
                data-row={r.oldIndex ?? ""}
                className={cn("min-h-[1.6em] px-3 py-1", tone, r.oldIndex === undefined && BLANK)}
              >
                {r.oldIndex === undefined ? "" : r.kind === "modify" || r.kind === "delete" || r.kind === "move"
                  ? segs(r.segments, "del", leftText)
                  : leftText}
              </div>
              <div
                data-testid="split-right"
                data-row={r.newIndex ?? ""}
                className={cn(
                  "min-h-[1.6em] border-l border-slate-100 px-3 py-1",
                  tone,
                  r.newIndex === undefined && BLANK,
                  r.newIndex !== undefined && r.kind === "insert" && SIDE_TONE.insert,
                  r.newIndex !== undefined && r.kind === "move" && SIDE_TONE.move,
                )}
              >
                {r.newIndex === undefined ? "" : r.kind === "modify" || r.kind === "insert" || r.kind === "move"
                  ? segs(r.segments, "ins", rightText)
                  : rightText}
              </div>
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}