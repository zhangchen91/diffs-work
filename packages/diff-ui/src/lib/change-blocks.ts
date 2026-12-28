/**
 * Change blocks, and which of their lines are out of the commit.
 *
 * A block is the unit a reviewer decides about: one contiguous change in one
 * hunk. Both layouts ask this module, so they cannot disagree — and the state is
 * held as line numbers, not row keys, so a line that is out of the commit stays
 * out when the layout changes.
 *
 * The reference model is DiffCode's `CommitTicks`: it keeps `removed` and `added`
 * as sets of line numbers and counts a hunk's state from them. Row keys are
 * deliberately not used here — the one-column and two-column views key the same
 * edit differently, which is how a tick could be visible in one layout and
 * missing in the other.
 */

/** Lines that are out of the commit, by side. */
export interface Excluded {
  /** Old-side line numbers. */
  removed: ReadonlySet<number>;
  /** New-side line numbers. */
  added: ReadonlySet<number>;
}

/** A row as a block builder needs it: an id, a kind, and its two line numbers. */
export interface BlockRow {
  key: string;
  kind: string;
  oldLine?: number | null;
  line?: number | null;
}

/** How much of a block is out of the commit. */
export type BlockState = "on" | "part" | "off";

/** One block, in the shape `BlockRow` describes. */
export interface RowBlock {
  id: string;
  rows: BlockRow[];
}

/**
 * Group rows into blocks: adjacent changes of the same kind.
 *
 * This is the one rule. Both layouts call it — one feeds `SplitRow`s, the other
 * its own unified rows — so a block boundary cannot differ between them.
 */
export function groupRows(rows: readonly BlockRow[]): RowBlock[] {
  const out: RowBlock[] = [];
  let run: BlockRow[] = [];
  // Removals and insertions that sit next to each other are two halves of one
  // change: `del` and `add` join, and so do `edit` and everything else.
  // Both vocabularies reach this: the split view says `del`/`add`, the one-column
  // view `delete`/`insert`.
  const norm = (k: string): string => {
    if (["del", "add", "delete", "insert", "edit", "move-edit", "extracted", "inlined", "renamed"].includes(k)) {
      return "change";
    }
    return k;
  };
  const flush = () => {
    if (run.length > 0) out.push({ id: run[0]!.key, rows: [...run] });
    run = [];
  };
  for (const r of rows) {
    if (r.kind === "context") {
      flush();
      continue;
    }
    if (run.length > 0 && norm(run[0]!.kind) !== norm(r.kind)) flush();
    run.push(r);
  }
  flush();
  return out;
}

/** A block's state, counted from the excluded line numbers. */
export function rowsState(rows: readonly BlockRow[], excluded: Excluded): BlockState {
  const { removed, added } = rowsLines(rows);
  const total = removed.length + added.length;
  let outCount = 0;
  for (const n of removed) if (excluded.removed.has(n)) outCount += 1;
  for (const n of added) if (excluded.added.has(n)) outCount += 1;
  if (total === 0 || outCount === 0) return "on";
  return outCount === total ? "off" : "part";
}

/** Every line number of a block, as the sets to change. */
export function rowsLines(rows: readonly BlockRow[]): { removed: number[]; added: number[] } {
  // A Set, not an array: one edit can be drawn as two rows carrying the same
  // side's number, and a duplicate would count twice against the block's total.
  const removed = new Set<number>();
  const added = new Set<number>();
  for (const r of rows) {
    if (r.oldLine != null) removed.add(r.oldLine);
    if (r.line != null) added.add(r.line);
  }
  return { removed: [...removed], added: [...added] };
}

/** Whether one row has a line that is out of the commit. */
export function lineExcluded(row: BlockRow, excluded: Excluded): boolean {
  if (row.oldLine != null && excluded.removed.has(row.oldLine)) return true;
  if (row.line != null && excluded.added.has(row.line)) return true;
  return false;
}
