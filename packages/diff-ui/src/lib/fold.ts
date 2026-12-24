/**
 * Folding the parts of a diff nobody needs to read.
 *
 * A 3000-line file with two changed lines is unreadable as one scroll; DiffCode
 * folds the runs between changes and leaves a few lines of context around each,
 * and that is the single biggest readability win in the whole viewer. This does
 * the same thing to hunks: every `context` run longer than two windows becomes
 * head + fold + tail, where the fold carries how many lines it stands for.
 *
 * The fold is a row in the model, not a CSS trick, so line numbers stay right,
 * searching and jumping keep working, and expanding is just a state change.
 */
import type { RichHunk, RichLine } from "../views/hunk-view";

/** A folded run of unchanged lines. */
export interface FoldRow {
  kind: "fold";
  /** How many lines the row stands for. */
  count: number;
  /** Identity of the fold, so "expand this one" can name it. */
  id: string;
}

/** A row of the rendered diff: a real line, or a fold. */
export type ViewRow = RichLine | FoldRow;

/** A hunk as the viewer shows it: rows may include folds. */
export interface ViewHunk {
  header: string;
  rows: ViewRow[];
}

export function isFold(row: ViewRow): row is FoldRow {
  return row.kind === "fold";
}

/**
 * Fold every `context` run longer than `2 × context + 1` rows.
 *
 * `context` is how many unchanged lines to keep on each side of a change; 3 is
 * DiffCode's default and the one a reader expects. `expanded` names the folds
 * that were opened, so a re-fold after a refresh does not close them again.
 */
export function foldHunks(hunks: RichHunk[], context: number, expanded: ReadonlySet<string> = new Set()): ViewHunk[] {
  return hunks.map((hunk, hunkIndex) => {
    const rows: ViewRow[] = [];
    let run: RichLine[] = [];
    let runStart = 0;

    const flush = () => {
      if (run.length === 0) return;
      // Short enough to read whole: keep every line.
      if (run.length <= context * 2 + 1) {
        rows.push(...run);
        run = [];
        return;
      }
      const id = `${hunkIndex}:${runStart}`;
      if (expanded.has(id)) {
        rows.push(...run);
      } else {
        const head = run.slice(0, context);
        const tail = run.slice(run.length - context);
        rows.push(...head);
        rows.push({ kind: "fold", count: run.length - context * 2, id });
        rows.push(...tail);
      }
      run = [];
    };

    for (const line of hunk.lines) {
      if (line.kind === "equal") {
        if (run.length === 0) runStart = hunk.lines.indexOf(line);
        run.push(line);
      } else {
        flush();
        rows.push(line);
      }
    }
    flush();
    return { header: hunk.header, rows };
  });
}

/** The `RichHunk` shape the shared renderer takes, with folds dropped. */
export function unfold(hunks: ViewHunk[]): RichHunk[] {
  return hunks.map((h) => ({
    header: h.header,
    lines: h.rows.filter((r): r is RichLine => !isFold(r)),
  }));
}

/** Every fold id currently in the view, for "expand all". */
export function foldIds(hunks: ViewHunk[]): string[] {
  const ids: string[] = [];
  for (const h of hunks) for (const r of h.rows) if (isFold(r)) ids.push(r.id);
  return ids;
}
