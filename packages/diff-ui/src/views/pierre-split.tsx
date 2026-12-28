import { colourFor, initials } from "../lib/blame-colour";
import { groupRows, rowsState, lineExcluded, rowsLines, type BlockRow, type BlockState, type Excluded, type RowBlock } from "../lib/change-blocks";
const EMPTY: Excluded = { removed: new Set(), added: new Set() };

/** A split row as the block rule sees it: a key, a kind, two line numbers. */
function toBlockRow(r: SplitRow): BlockRow {
  return { key: r.key, kind: r.type, oldLine: r.left?.line ?? null, line: r.right?.line ?? null };
}
import * as React from "react";
import { cn } from "../lib/cn";
import type { CharMark, Connector, MoveFold, SplitRow } from "../lib/pierre-model";
import { CodeLine } from "./code-line";

/**
 * The two-column diff, drawn to Pierre's contract.
 *
 * Pierre (`diffs-container`, the renderer behind sem-jiff's review UI) lays a comparison out as a
 * grid of rows with a narrow connector gutter between the two columns. This component reproduces
 * that shape:
 *
 * - the two columns are one grid, so a row's left and right halves share a height and a top edge —
 *   the thing that makes the eye travel straight across;
 * - the gutter is its own column, and a moved block draws a filled band in it from where the text
 *   was to where it is now (`connectorPath` gives the geometry);
 * - word-level marks are char ranges over the line, so only the characters that changed are tinted.
 *
 * The colours follow Pierre's palette (`--diffs-dark-addition-color` etc.) rather than inventing a
 * new one: a reader moving between tools should not have to re-learn what "green" means.
 */

/** Pierre's colours, as CSS. Kept here so a surface with no stylesheet (a terminal, an email) can
 *  still name the same four tones. */
export const PIERRE_TONE = {
  addition: "#07c480",
  deletion: "#ff2e3f",
  modified: "#009fff",
  moved: "#a78bfa",
} as const;

/** The row height, in px. Fixed so the connector geometry (fractions × rows × height) is exact. */
const ROW_H = 20;

/**
 * A sem-jiff-style gutter mark: a small filled badge rather than a bare glyph. The baseline
 * paints modified as a purple dot and move/inline as a blue arrow badge — a plain character
 * is easy to miss next to a line number, which is why the left side looked unmarked.
 */
function GutterMark({ mark, tone }: { mark: string; tone: string }): React.ReactElement {
  if (!mark || mark === " ") return <span className="w-3.5" />;
  const hex = tone.match(/#[0-9a-fA-F]{6}/)?.[0] ?? "#64748b";
  return (
    <span
      className={cn(
        "inline-flex h-[15px] w-[15px] shrink-0 items-center justify-center rounded-[3px] text-[10px] font-bold leading-none text-white",
        mark === "•" && "rounded-full",
      )}
      style={{ backgroundColor: hex }}
    >
      {mark === "⇅" ? "»" : mark === "-" ? "−" : mark}
    </span>
  );
}

/**
 * Paint one line, tinting the character ranges the diff marked.
 *
 * `tokens` is optional: the caller may have already split the line into syntax spans. Without it
 * the line is one plain run, which is what a language with no grammar gets.
 */
function LineText({
  text,
  marks,
  tone,
  tokens,
}: {
  text: string;
  marks?: CharMark[];
  tone: "add" | "del" | "none";
  tokens?: Array<{ text: string; className?: string }>;
}): React.ReactElement {
  const markAt = React.useMemo(() => {
    const map = new Map<number, CharMark>();
    for (const m of marks ?? []) for (let i = m.start; i < m.start + m.length; i += 1) map.set(i, m);
    return map;
  }, [marks]);

  if (!marks?.length && tokens?.length) {
    // Colour only: no character marks, so the syntax spans pass through untouched.
    return (
      <>
        {tokens.map((t, i) => (
          <span key={i} className={t.className}>
            {t.text}
          </span>
        ))}
      </>
    );
  }

  // No word-level marks, but the line still needs syntax colouring — sem-jiff highlights every
  // token on every line, and a plain grey string next to a tinted one reads as "not code".
  if (!marks?.length) return text ? <CodeLine text={text} file="" /> : <> </>;

  // A marked line is built character by character so a mark can start and end mid-span. Runs of
  // the same mark are grouped, which keeps the DOM small on a long line.
  const out: React.ReactNode[] = [];
  let run = "";
  let runMark: CharMark | undefined;
  const flush = (i: number) => {
    if (!run) return;
    if (!runMark) out.push(<CodeLine key={`p${i}`} text={run} file="" />);
    else
      out.push(
        <span
          key={`m${i}`}
          data-char={runMark.start}
          className={
            runMark.op === "ins"
              ? "rounded-[2px] bg-[#07c480]/25"
              : "rounded-[2px] bg-[#ff2e3f]/25 line-through decoration-[#ff2e3f]/60"
          }
        >
          {run}
        </span>,
      );
    run = "";
  };
  for (let i = 0; i < text.length; i += 1) {
    const m = markAt.get(i);
    if (m !== runMark) {
      flush(i);
      runMark = m;
    }
    run += text[i];
  }
  flush(text.length);
  if (!out.length) out.push(<span key="empty"> </span>);
  void tone;
  return <>{out}</>;
}

export function PierreSplitView({
  rows,
  connectors,
  folds,
  oldMarks,
  newMarks,
  tokensOf,
  file,
  ticks,
  wrap,
  blame,
}: {
  rows: SplitRow[];
  connectors: Connector[];
  folds?: MoveFold[];
  oldMarks: Map<string, CharMark[]>;
  newMarks: Map<string, CharMark[]>;
  tokensOf?: (row: SplitRow, side: "old" | "new") => Array<{ text: string; className?: string }> | undefined;
  file?: string;
  /**
   * Optional ticks, for a client that commits a selection.
   *
   * State is line numbers, not row keys: the one-column view keys the same edit
   * differently, and a tick has to survive a change of layout.
   */
  ticks?: {
    excluded?: Excluded;
    /** Toggle a whole change block. */
    onToggleBlock?: (block: RowBlock) => void;
  };
  /** `nowrap` keeps one line to one row. This view never wrapped until now. */
  wrap?: "wrap" | "nowrap";
  /** One blamed line, as `git blame` reports it, indexed by line number. */
  blame?: Array<{ line: number; author: string; date: string }> | null;
}): React.ReactElement {
  const [expandedFolds, setExpandedFolds] = React.useState<Set<string>>(new Set());
  const toggleFold = (id: string) => setExpandedFolds(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  });

  const foldAtKey = React.useMemo(() => {
    const map = new Map<string, MoveFold>();
    for (const fold of folds ?? []) {
      if (fold.rowKeys.length > 0) map.set(fold.rowKeys[0], fold);
    }
    return map;
  }, [folds]);

  // Only the rows inside a fold get the "moved" annotation — a one-line relocation is just
  // context that shifted, and sem-jiff does not label those.
  const movedFoldKeys = React.useMemo(() => {
    const keys = new Set<string>();
    for (const fold of folds ?? []) for (const key of fold.rowKeys) keys.add(key);
    return keys;
  }, [folds]);

  const hiddenKeys = React.useMemo(() => {
    const hidden = new Set<string>();
    for (const fold of folds ?? []) {
      if (!expandedFolds.has(fold.id)) {
        for (const key of fold.rowKeys) hidden.add(key);
      }
    }
    return hidden;
  }, [folds, expandedFolds]);

  // Independent columns: left sorted by old-line, right sorted by new-line.
  const leftRows = React.useMemo(() =>
    rows.filter(r => r.left != null && !hiddenKeys.has(r.key))
        .sort((a, b) => (a.left!.line ?? 0) - (b.left!.line ?? 0)),
  [rows, hiddenKeys]);

  // A fold is a left-side affordance only: the destination lines stay visible on the right,
  // labelled "moved", the way sem-jiff draws them.
  const rightRows = React.useMemo(() =>
    rows.filter(r => r.right != null)
        .sort((a, b) => (a.right!.line ?? 0) - (b.right!.line ?? 0)),
  [rows]);

  // Fold bars for left side only
  // Blocks, and which block each row opens. Computed from the rows, so both
  // layouts see the same boundaries.
  // One map for the whole file, not a scan per row.
  const blameAt = React.useMemo(() => {
    const map = new Map<number, { author: string; date: string }>();
    for (const b of blame ?? []) map.set(b.line, b);
    return map;
  }, [blame]);

  const { blockAtRow, stateOf } = React.useMemo(() => {
    const map = new Map<string, RowBlock>();
    const states = new Map<string, BlockState>();
    for (const b of groupRows(rows.map(toBlockRow))) {
      for (const r of b.rows) map.set(r.key, b);
      states.set(b.id, rowsState(b.rows, ticks?.excluded ?? EMPTY));
    }
    return { blockAtRow: map, stateOf: states };
  }, [rows, ticks?.excluded]);

  const leftFoldBars = React.useMemo(() => {
    const bars: Array<{ fold: MoveFold; beforeLine: number }> = [];
    for (const fold of folds ?? []) {
      // Kept whether open or closed: a closed bar is the only way back.
      bars.push({ fold, beforeLine: fold.oldRange.start });
    }
    return bars.sort((a, b) => a.beforeLine - b.beforeLine);
  }, [folds, expandedFolds]);

  const ROW_H_LOCAL = 20;

  // The left column paints fold bars between rows, so a row's index is not its visual position.
  // Build the exact slot order once; a connector whose source rows are all folded anchors on the
  // fold bar instead of disappearing or pointing at the wrong row.
  const leftVisual = React.useMemo(() => {
    const slots: Array<{ connectors: string[] }> = [];
    let fi = 0;
    const addFold = (bar: { fold: MoveFold }) => {
      const ids = new Set<string>();
      for (const key of bar.fold.rowKeys) {
        const r = rows.find((x) => x.key === key);
        if (r?.connector) ids.add(r.connector.id);
      }
      slots.push({ connectors: [...ids] });
    };
    for (const row of leftRows) {
      while (fi < leftFoldBars.length && leftFoldBars[fi].beforeLine <= (row.left?.line ?? Infinity)) {
        addFold(leftFoldBars[fi++]);
      }
      slots.push({ connectors: row.connector ? [row.connector.id] : [] });
    }
    while (fi < leftFoldBars.length) addFold(leftFoldBars[fi++]);
    return slots;
  }, [leftRows, leftFoldBars, rows]);

  const renderSide = (side: "old" | "new", sideRows: SplitRow[]) => {
    const marks = side === "old" ? oldMarks : newMarks;
    const isLeft = side === "old";
    const items: React.ReactNode[] = [];
    let foldIdx = 0;
    // One label per block: sem-jiff tags the representative line, not every line of a
    // multi-line operation. Repetition made extraction/inlining read as noise.
    let lastType = "";
    let runLen = 0;

    for (const row of sideRows) {
      if (row.type !== lastType) { lastType = row.type; runLen = 0; } else runLen += 1;
      const rowText = (isLeft ? row.left?.text : row.right?.text) ?? "";
      const isFuncHeader = /^(?:export\s+)?function\s+\w+/.test(rowText);
      // A move that did not earn a fold is a context shift in the baseline: keep its
      // connector in the model, but do not paint a move badge/background on the row.
      const visualType = row.type === "move" && !movedFoldKeys.has(row.key) ? "context" : row.type;
      if (isLeft) {
        while (foldIdx < leftFoldBars.length && leftFoldBars[foldIdx].beforeLine <= (row.left?.line ?? Infinity)) {
          const fold = leftFoldBars[foldIdx].fold;
          items.push(
            <button key={`fold-${fold.id}`} onClick={() => toggleFold(fold.id)}
              className="flex h-5 w-full items-center gap-2 border-y border-line/40 bg-[#a78bfa]/5 px-3 text-left text-[11px] text-[#38bdf8] hover:bg-[#a78bfa]/10"
              data-testid="move-fold" data-fold-id={fold.id}>
              <GutterMark mark="⇅" tone="text-[#38bdf8]" />
              <span>{expandedFolds.has(fold.id) ? `收起 ${fold.count} 行移动` : `Moved ${fold.count} lines`}</span>
              <span className="text-slate-600">{expandedFolds.has(fold.id) ? "▴" : "◇"}</span>
              <span className="ml-2 h-px flex-1 bg-[#38bdf8]/30" />
            </button>
          );
          foldIdx++;
        }
      }

      // An extracted body line paired with an existing source line was relocated, not written
      // anew: paint it like the source side (blue arrow) instead of a green "+". Only the new
      // function header and genuinely new statements keep the addition mark.
      const relocatedExtract = !isLeft && row.type === "extracted" && row.sameAsSource === true;
      const tone =
        relocatedExtract || (visualType === "extracted" && isLeft) ? "bg-[#1d3a4d]/50"
        : visualType === "add" || visualType === "extracted" ? "bg-[#07c480]/10"
        : visualType === "del" ? "bg-[#ff2e3f]/10"
        : visualType === "edit" || visualType === "move-edit" ? "bg-[#009fff]/10"
        : visualType === "move" ? "bg-[#a78bfa]/10"
        : visualType === "renamed" ? "bg-[#f59e0b]/10"
        : visualType === "inlined" ? "bg-[#1d3a4d]/50" : "";
      const mark =
        relocatedExtract || (visualType === "extracted" && isLeft) ? "⇅"
        : visualType === "add" || visualType === "extracted" ? "+"
        : visualType === "del" ? "−"
        : visualType === "edit" || visualType === "renamed" ? "•"
        : visualType === "move" || visualType === "move-edit" ? "⇅"
        : visualType === "inlined" ? "↙" : " ";
      const markTone =
        relocatedExtract || (visualType === "extracted" && isLeft) ? "text-[#38bdf8]"
        : visualType === "add" || visualType === "extracted" ? "text-[#07c480]"
        : visualType === "del" ? "text-[#ff2e3f]"
        : visualType === "edit" || visualType === "move-edit" ? "text-[#a78bfa]"
        : visualType === "move" ? "text-[#a78bfa]"
        : visualType === "renamed" ? "text-[#a78bfa]"
        : visualType === "inlined" ? "text-[#38bdf8]" : "text-slate-700";
      // sem-jiff writes the semantic operation once at the end of the block's representative
      // line. For an extracted function the new header is not itself extracted — the first
      // body line is — so skip the header when placing that label.
      const annotation =
        visualType === "extracted" ? ((isLeft ? runLen === 0 : runLen === 1 && !isFuncHeader) ? "extracted" : "")
        : visualType === "inlined" ? (runLen === 0 ? "inlined" : "")
        : visualType === "renamed" ? "renamed"
        : visualType === "move" && movedFoldKeys.has(row.key) && !isLeft && runLen === 0 ? "moved" : "";

      const line = isLeft ? row.left : row.right;
      // The box sits on the old side of a change row only: one control per row,
      // not one per column. A row that is out of the commit is dimmed, so the
      // tick shows on the row it belongs to.
      // One box per change block, on its first row. A block is a run of adjacent
      // changes of one kind, computed by the same module the other layout uses.
      const block = ticks ? blockAtRow.get(row.key) : undefined;
      const isFirstOfBlock = block !== undefined && block.rows[0]!.key === row.key;
      const tickable = !!ticks && isLeft && block !== undefined && isFirstOfBlock;
      const state: BlockState = block ? (stateOf.get(block.id) ?? "on") : "on";
      const ticked = state === "on";
      const excludedHere = ticks ? lineExcluded(toBlockRow(row), ticks.excluded ?? EMPTY) : false;
      const blamed = !isLeft && row.right ? blameAt.get(row.right.line) : undefined;
      items.push(
        <div
          key={`${row.key}-${side}`}
          data-kind={row.type}
          data-key={row.key}
          className={cn("flex items-stretch", tone, ticks && visualType !== "context" && excludedHere && "!bg-transparent opacity-40 saturate-0 line-through decoration-slate-600")}
        >
          {ticks && isLeft ? (
            <div
              className="flex w-[22px] shrink-0 cursor-pointer items-center justify-center"
              onClick={(e) => {
                // The box is drawn once per block; the column takes the click, so
                // a row without a visible box still toggles the block.
                if (!block) return;
                e.stopPropagation();
                ticks.onToggleBlock?.(block);
              }}
              title={block ? (state === "on" ? "整块不进提交" : "整块进提交") : undefined}
            >
              {tickable ? (
                <span className={"rd-box " + state} aria-pressed={state === "on"}>
                  {state === "on" ? "✓" : state === "part" ? "–" : ""}
                </span>
              ) : null}
            </div>
          ) : null}
          {blame && !isLeft ? (
            <div
              className="flex w-[46px] shrink-0 select-none items-center justify-end pr-1 text-[10px]"
              title={blamed ? `${blamed.author} · ${blamed.date}` : undefined}
            >
              {blamed ? (
                <span className="rounded px-1 py-px" style={{ background: colourFor(blamed.author) + "33", color: colourFor(blamed.author) }}>
                  {initials(blamed.author)}
                </span>
              ) : null}
            </div>
          ) : null}
          <div className={cn("flex shrink-0 select-none items-center gap-1 border-r border-line/40 px-1 text-[11px] tabular-nums", tone)}>
            <span className="text-slate-600">{line?.line ?? ""}</span>
            <GutterMark mark={mark} tone={markTone} />
          </div>
          <div className={cn("min-w-0 flex-1 overflow-hidden px-2", wrap === "nowrap" ? "whitespace-pre" : "whitespace-pre-wrap", tone)}>
            {line ? <LineText text={line.text} marks={marks.get(row.key)} tone={isLeft ? "del" : "add"} tokens={tokensOf?.(row, side)} /> : null}
            {annotation ? <span className="ml-3 select-none text-slate-500">{annotation}</span> : null}
          </div>
        </div>
      );
    }

    if (isLeft) {
      while (foldIdx < leftFoldBars.length) {
        const fold = leftFoldBars[foldIdx].fold;
        items.push(
          <button key={`fold-${fold.id}`} onClick={() => toggleFold(fold.id)}
            className="flex h-5 w-full items-center gap-2 border-y border-line/40 bg-[#a78bfa]/5 px-3 text-left text-[11px] text-[#38bdf8] hover:bg-[#a78bfa]/10"
            data-testid="move-fold" data-fold-id={fold.id}>
            <GutterMark mark="⇅" tone="text-[#38bdf8]" />
            <span>Moved {fold.count} lines</span>
            <span className="text-slate-600">◇</span>
            <span className="ml-2 h-px flex-1 bg-[#38bdf8]/30" />
          </button>
        );
        foldIdx++;
      }
    }
    return items;
  };

  const maxRows = Math.max(leftRows.length + leftFoldBars.length, rightRows.length);

  return (
    <div
      className="h-full overflow-auto font-mono text-[12.5px]"
      style={{ lineHeight: `${ROW_H_LOCAL}px` }}
      data-testid="pierre-split"
      data-file={file}
    >
      <div className="grid grid-cols-[1fr_20px_1fr] border-b border-line/60 text-[11px] text-slate-500">
        <div className="px-3 py-1">旧版</div>
        <div />
        <div className="px-3 py-1">新版</div>
      </div>
      <div className="relative grid grid-cols-[1fr_20px_1fr]">
        <div className="min-w-0 overflow-hidden">{renderSide("old", leftRows)}</div>
        <div className="relative" style={{ minHeight: maxRows * ROW_H_LOCAL }}>
          <svg className="pointer-events-none absolute top-0 left-0" width={20} height={maxRows * ROW_H_LOCAL}
            viewBox={`0 0 20 ${maxRows * ROW_H_LOCAL}`} aria-hidden="true" data-testid="pierre-connectors">
            <defs>
              <pattern id="hatch-move" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill={PIERRE_TONE.moved} fillOpacity="0.10" />
                <line x1="0" y1="0" x2="0" y2="6" stroke={PIERRE_TONE.moved} strokeOpacity="0.55" strokeWidth="1" />
              </pattern>
              <pattern id="hatch-edit" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
                <rect width="6" height="6" fill={PIERRE_TONE.modified} fillOpacity="0.10" />
                <line x1="0" y1="0" x2="0" y2="6" stroke={PIERRE_TONE.modified} strokeOpacity="0.55" strokeWidth="1" />
              </pattern>
            </defs>
            {connectors.map((c) => {
              // Geometry follows the painted slots: a collapsed source is represented by its
              // fold bar, and every visible row keeps the same y on both sides of the gutter.
              const leftIdx = leftVisual.findIndex(s => s.connectors.includes(c.id));
              const rightIdx = rightRows.findIndex(r => r.connector?.id === c.id);
              if (leftIdx < 0 || rightIdx < 0) return null;
              const leftCount = leftVisual.filter(s => s.connectors.includes(c.id)).length;
              const rightCount = rightRows.filter(r => r.connector?.id === c.id).length;
              const fromTop = leftIdx * ROW_H_LOCAL + 0.5;
              const fromBottom = (leftIdx + leftCount) * ROW_H_LOCAL;
              const toTop = rightIdx * ROW_H_LOCAL + 0.5;
              const toBottom = (rightIdx + rightCount) * ROW_H_LOCAL;
              const mid = 10;
              const colour = c.tone === "move" ? PIERRE_TONE.moved : PIERRE_TONE.modified;
              return (
                <path key={c.id}
                  d={`M 0 ${fromTop} C ${mid} ${fromTop}, ${mid} ${toTop}, 20 ${toTop} L 20 ${toBottom} C ${mid} ${toBottom}, ${mid} ${fromBottom}, 0 ${fromBottom} Z`}
                  fill={`url(#hatch-${c.tone === "move" ? "move" : "edit"})`} stroke={colour} strokeOpacity={0.55} strokeWidth={1} />
              );
            })}
          </svg>
        </div>
        <div className="min-w-0 overflow-hidden">{renderSide("new", rightRows)}</div>
      </div>
    </div>
  );
}
