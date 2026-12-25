/**
 * diffs.work rendering adapter.
 *
 * The review panel (ported from dsh-diff-approval) keeps its own interaction
 * model — block navigation, keep/revert, comments, search, selection — but the
 * diff *semantics* and syntax colours come from diffs.work's own engine and
 * highlighter. Only these two pure functions are swapped in; every interaction
 * keeps reading the same row/highlight shapes it always did.
 */
import type { CSSProperties } from 'react';
import { diffText } from '../../../../packages/core-text/src/index.ts';
import { highlightLines } from '../../../../packages/diff-ui/src/lib/highlight.ts';
import { tokenDeclaration } from '../../../../packages/diff-ui/src/lib/token-colours.ts';
import { alignChangedBlock, intraRunsOf } from './whole-file-diff.ts';
import type { WholeFileDiff, WholeFileDiffRow } from './whole-file-diff.ts';
import type { HighlightSpan } from './highlight.ts';

/** Ours: build the panel's row model with diffs.work's line diff. */
export function ourComputeWholeFileDiff(oldText: string, newText: string): WholeFileDiff {
  const result = diffText(oldText, newText, Number.MAX_SAFE_INTEGER);
  const rows: WholeFileDiffRow[] = [];
  for (const h of result.hunks) {
    for (const l of h.lines) {
      if (l.kind === 'equal') {
        rows.push({ kind: 'context', text: l.text, oldLine: l.oldLine ?? undefined, newLine: l.newLine ?? undefined });
      } else if (l.kind === 'delete') {
        rows.push({ kind: 'del', text: l.text, oldLine: l.oldLine ?? undefined, newLine: undefined });
      } else {
        rows.push({ kind: 'add', text: l.text, oldLine: undefined, newLine: l.newLine ?? undefined });
      }
    }
  }
  return { rows, removed: result.removed, added: result.added };
}

/** `color:#x;font-style:italic` → React style object. */
function styleOf(kind: 'comment' | 'string' | 'keyword'): CSSProperties {
  const style: CSSProperties = {};
  for (const decl of tokenDeclaration(kind).split(';')) {
    const idx = decl.indexOf(':');
    if (idx < 0) continue;
    const key = decl.slice(0, idx).replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());
    (style as Record<string, string>)[key] = decl.slice(idx + 1);
  }
  return style;
}

/** Ours: tokenise a window of lines with diffs.work's highlighter. */
export function ourHighlightWindow(
  lines: readonly string[],
  file: string | undefined,
  from: number,
  to: number,
): { runs: HighlightSpan[][] } | undefined {
  const start = Math.max(0, from);
  const end = Math.min(lines.length, to);
  if (end <= start) return undefined;
  // Our highlighter keeps block-comment state across lines; `highlightLines`
  // returns one token array per line in the same shape the panel expects.
  const tokenLines = highlightLines([...lines], file ?? '');
  const runs: HighlightSpan[][] = tokenLines.map((tokens, i) =>
    i < start || i >= end ? [] : tokens.map((t) => ({
      text: t.text,
      style: t.kind === null ? {} : styleOf(t.kind),
    })),
  );
  return { runs };
}

/** Ours: intra-line runs for a matched del/add pair, via the similarity-gated `intraRunsOf`. */
export function ourComputeIntraLineDiff(
  rows: readonly WholeFileDiffRow[],
  alignBySimilarity = false,
): Map<number, import('./whole-file-diff.ts').IntraRun[]> {
  const result = new Map<number, import('./whole-file-diff.ts').IntraRun[]>();
  let i = 0;
  while (i < rows.length) {
    if (rows[i]!.kind !== 'del') { i++; continue; }
    const delIndices: number[] = [];
    while (i < rows.length && rows[i]!.kind === 'del') delIndices.push(i++);
    const addIndices: number[] = [];
    while (i < rows.length && rows[i]!.kind === 'add') addIndices.push(i++);
    const alignment = alignChangedBlock(
      delIndices.map((index) => ({ index, text: rows[index]!.text })),
      addIndices.map((index) => ({ index, text: rows[index]!.text })),
      alignBySimilarity,
    );
    if (alignBySimilarity && !alignment.usedSimilarity) continue;
    for (const pair of alignment.pairs) {
      // Go through `intraRunsOf` rather than calling `charDiff` directly: it
      // applies the similarity gate (and the long-line cap) that decides whether
      // a del/add pair is an *edit* worth annotating character by character, or
      // a rewrite whose two lines only chance to share a few letters. Without it
      // a rewritten line gets dozens of alternating same/del/add runs, which
      // render as interleaved fragments rather than readable code.
      const runs = intraRunsOf(rows[pair.delIndex]!.text, rows[pair.addIndex]!.text);
      if (!runs) continue;
      result.set(pair.delIndex, runs.del);
      result.set(pair.addIndex, runs.add);
    }
  }
  return result;
}
