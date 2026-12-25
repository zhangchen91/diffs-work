/**
 * Pairing a hunk's lines into the two columns.
 *
 * The site pairs a run of removals against the run of additions that follows it:
 * the first removal sits opposite the first addition, and a side that runs out
 * leaves its column blank. Pairing by index keeps the columns aligned even when
 * the counts differ.
 */
import type { RichLine } from "../views/hunk-view";

export interface SplitPair {
  left?: RichLine;
  right?: RichLine;
  change: boolean;
  /** Set when this row is the destination of a block that travelled. */
  moved?: boolean;
}

/** The label the site shows on a row that is not a plain add or remove. */
export function splitTag(kind: string | undefined, moved: boolean): string | null {
  if (kind === "move") return moved ? "moved" : null;
  if (kind === "style") return "reformatted";
  return null;
}

export function splitRows(lines: RichLine[]): SplitPair[] {
  const out: SplitPair[] = [];
  let i = 0;
  while (i < lines.length) {
    const l = lines[i]!;
    if (l.kind === "equal" || l.kind === "move" || l.kind === "style") {
      out.push({ left: l, right: l, change: false });
      i += 1;
      continue;
    }
    const dels: RichLine[] = [];
    const ins: RichLine[] = [];
    while (i < lines.length && lines[i]!.kind === "delete") dels.push(lines[i++]!);
    while (i < lines.length && lines[i]!.kind === "insert") ins.push(lines[i++]!);
    if (dels.length === 0 && ins.length === 0) {
      // Nothing consumed (a stray kind): emit it on the left so no line is lost.
      out.push({ left: lines[i], change: true });
      i += 1;
      continue;
    }
    for (let k = 0; k < Math.max(dels.length, ins.length); k += 1) {
      out.push({ left: dels[k], right: ins[k], change: true });
    }
  }
  // A run of three or more moved rows is a block that travelled; a shorter run
  // is a line that shifted, which the site leaves unlabelled so a reformat does
  // not put a tag on every row.
  let run: SplitPair[] = [];
  const flush = () => {
    if (run.length >= 3) for (const p of run) p.moved = true;
    run = [];
  };
  for (const p of out) {
    if (p.left?.kind === "move" || p.right?.kind === "move") run.push(p);
    else flush();
  }
  flush();
  return out;
}
