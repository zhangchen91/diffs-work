import * as React from "react";
import { cn } from "../lib/cn";
import type { CharMark, Connector, SplitRow } from "../lib/pierre-model";
import { CodeLine } from "./code-line";
import { colourFor, initials } from "../lib/blame-colour";
import { groupRows, rowsState, type RowBlock, type BlockState, type Excluded } from "../lib/change-blocks";
import { PIERRE_TONE } from "./pierre-split";

/**
 * The one-column code view.
 *
 * There is no reference to copy here — sem-jiff and Pierre both draw two columns — so this is
 * designed from what a reader actually needs, in the order they need it:
 *
 * 1. **The new file leads.** Rows follow the NEW file's line numbers top to bottom, so the text a
 *    reviewer will ship is the spine of the page. A deleted line has no new number; it is printed
 *    immediately above the line that took its place, marked `−`, which is where a reader looks for
 *    "what did this become".
 * 2. **One line, one row.** The same source line never appears twice — not as `⇅` and again as
 *    plain context, not as an edit and again as its own addition. The two-column model already
 *    pairs them; this view just refuses to draw a pair twice.
 * 3. **Moves say where from.** A relocated block is tinted violet and carries its origin
 *    (`移自 2–6`), which is the one fact a single column cannot show by position alone.
 * 4. **Word-level marks stay word-level.** Only the characters that changed are tinted, using
 *    Pierre's palette, so an amount going from 1.05 to 1.13 reads as two numbers and not as a
 *    rewritten line.
 * 5. **Structure is named, not implied.** A row that the AST layer identified as a declaration
 *    change carries a `◆` and its symbol, so a reader knows a signature moved rather than a
 *    statement.
 */

/** A row of the one-column view: which side it came from, and what it means. */
export interface UnifiedRow {
  key: string;
  kind: "context" | "insert" | "delete" | "edit" | "move" | "move-edit" | "renamed" | "inlined" | "extracted";
  /** The new-side number to print; `null` for a deletion, which has none. */
  line: number | null;
  /**
   * The old-side number, when the row has one.
   *
   * Both are carried so a block can be found by line number in either layout;
   * the printed `line` is only ever the number the reader sees.
   */
  oldLine?: number | null;
  /** The text to print. For an edit this is the NEW text. */
  text: string;
  /** Word-level marks into `text` (insertions). */
  marks?: CharMark[];
  /** Deleted character marks, rendered struck inline with the new text. */
  oldMarks?: CharMark[];
  /** For edit rows: the old text, used to build the inline old→new diff. */
  oldText?: string;
  /** Short gray hint at the end of the line (`moved`, `extracted`, …). */
  annotation?: string;
  /** Where a moved block came from, e.g. `2–6`. */
  movedFrom?: string;
  /** The AST-level summary of this row, when the structure layer named it. */
  symbol?: string;
}

/**
 * Fold the two-column rows into one column.
 *
 * The two-column model already paired every line; this keeps one row per pair, printing the NEW
 * text (the file the reader will ship) and keeping the old text only where the change IS a
 * deletion — there is nothing else to print for a line that no longer exists.
 */
export function toUnifiedRows(
  rows: SplitRow[],
  connectors: Connector[],
  newMarks: Map<string, CharMark[]>,
  oldMarks?: Map<string, CharMark[]>,
): UnifiedRow[] {
  const moveSpans = new Map<string, { from: string; to: string }>();
  for (const c of connectors) {
    if (c.kind !== "moved") continue;
    moveSpans.set(c.id, { from: "", to: "" });
  }
  // Work out each moved block's old span from the rows that carry its connector.
  const spans = new Map<string, { fromStart: number; fromEnd: number }>();
  rows.forEach((row) => {
    if (!row.connector || row.type !== "move") return;
    const cur = spans.get(row.connector.id) ?? { fromStart: Infinity, fromEnd: -1 };
    if (row.left) {
      cur.fromStart = Math.min(cur.fromStart, row.left.line);
      cur.fromEnd = Math.max(cur.fromEnd, row.left.line);
    }
    spans.set(row.connector.id, cur);
  });

  // Inline merge rule: two lines are one edit when the thing they declare/assign is the same.
  // `total = 0` → `total = sum(...)` and `def get_output(script):` → `def get_output(script, x)`
  // keep their subject, so they belong on one row with inline marks. `pub fn legacy_label` →
  // `pub fn grand_total` changes the subject: show old struck and new clean instead of stitching
  // the two names into gibberish. Lines with no subject (a bare `5` → `7`) are one edit too.
  const subjectOf = (text: string): string | null => {
    const t = text.trim();
    const m = t.match(/^(?:pub\s+)?fn\s+([A-Za-z_$][\w$]*)/)
      ?? t.match(/^def\s+([A-Za-z_$][\w$]*)/)
      ?? t.match(/^([A-Za-z_$][\w$]*)\s*=/);
    return m ? m[1] : null;
  };
  const sameEdit = (before: string, after: string): boolean => {
    const a = subjectOf(before), b = subjectOf(after);
    if (a || b) return a != null && a === b;
    return true;
  };
  const out: UnifiedRow[] = [];
  let pendingDels: SplitRow[] = [];
  // The two-column view labels once per block, and only semantic operations. "added"/"edited"
  // are already said by the gutter mark and the tint; printing them again is noise.
  let lastAnnotation: string | undefined;
  const emit = (row: UnifiedRow) => {
    if (row.annotation && row.annotation === lastAnnotation) row = { ...row, annotation: undefined };
    lastAnnotation = row.annotation ?? (row.kind === "context" || row.kind === "delete" ? undefined : lastAnnotation);
    out.push(row);
  };
  const flushDels = () => {
    if (!pendingDels.length) return;
    // A run of deletions is one block, not a scattered series of struck lines. Keeping them
    // together at the point where the old text was replaced is how a reviewer reads a removal.
    const texts = pendingDels.map((r) => r.left?.text ?? "");
    emit({
      key: pendingDels[0].key,
      kind: "delete",
      line: null,
      text: texts.join("\n"),
      annotation: texts.length > 1 ? `−${texts.length} lines` : undefined,
    });
    pendingDels = [];
  };
  for (const row of rows) {
    if (row.type === "del") {
      if (row.left) pendingDels.push(row);
      continue;
    }
    flushDels();
    if (row.type === "context") {
      if (row.right) emit({ key: row.key, kind: "context", line: row.right.line, oldLine: row.left?.line ?? null, text: row.right.text });
      continue;
    }
    if (row.type === "move" || row.type === "move-edit") {
      // Each moved row shows its OWN original line number. For move-edit rows, the row also
      // carries word-level marks (from the merged edit hunk), so the inline highlighting shows
      // what changed within the moved block.
      const from = row.left?.line != null ? String(row.left.line) : "";
      const target = row.right ?? row.left;
      if (!target) continue;
      emit({
        key: row.key,
        kind: row.type === "move-edit" ? "move-edit" : "move",
        line: row.right?.line ?? null,
        oldLine: row.left?.line ?? null,
        text: row.right?.text ?? row.left?.text ?? "",
        movedFrom: from || undefined,
        marks: newMarks.get(row.key),
        oldMarks: oldMarks?.get(row.key),
        annotation: "moved",
      });
      continue;
    }
    // insert / edit / renamed / inlined / extracted: the new side is what the reader will ship.
    const side = row.right ?? row.left;
    if (!side) continue;
    const kindMap: Record<string, UnifiedRow["kind"]> = {
      add: "insert", edit: "edit", renamed: "renamed", inlined: "inlined", extracted: "extracted",
    };
    // `markFrom` is the text a row replaced when extraction reused its other half; without it
    // the new call site loses its inline `0 → sumItems(...)` mark in the single column.
    const oldText = row.left?.text ?? row.markFrom;
    const annotation = ({ renamed: "renamed", inlined: "inlined", extracted: "extracted" } as Record<string,string>)[row.type];
    if (oldText && oldText !== side.text && !sameEdit(oldText, side.text)) {
      emit({ key: row.key + "-old", kind: "delete", line: null, oldLine: row.left?.line ?? null, text: oldText });
    }
    emit({
      key: row.key,
      kind: row.right ? (kindMap[row.type] ?? "insert") : "delete",
      line: row.right?.line ?? null,
        oldLine: row.left?.line ?? null,
      text: side.text,
      marks: newMarks.get(row.key),
      oldMarks: oldMarks?.get(row.key),
      oldText: oldText && oldText !== side.text && sameEdit(oldText, side.text) ? oldText : undefined,
      annotation,
    });
  }
  flushDels();
  void moveSpans;
  return out;
}

/**
 * Paint one line.
 *
 * Without word marks the line goes through the site's highlighter (`CodeLine`), so an unchanged or
 * wholly-added line keeps its syntax colours — the earlier rewrite drew plain text and the page
 * lost the colour it had. With marks the line is split by character instead: a mark is a character
 * range, and re-tokenising across it would have to guess where the range lands in the token stream.
 */
/**
 * Paint one line with both syntax colour AND word-level marks.
 *
 * The earlier version drew marked characters as tinted spans but left the unmarked text as a plain
 * `<span>` — no colour at all. A reader looking at `total = sum(numbers)` saw green on `sum(numbers)`
 * but grey on `total = `, which reads as "the rest is not code". Every segment now goes through the
 * site's highlighter, and only the marked runs get an extra background tint on top.
 *
 * For deletions the tint is red with a strikethrough; for insertions it is green. The "same" parts
 * keep their syntax colour without any overlay, which is exactly what makes the changed characters
 * pop against the unchanged ones.
 */
function RowText({ text, marks, file, strike }: { text: string; marks?: CharMark[]; file?: string; strike?: boolean }): React.ReactElement {
  if (!marks?.length) {
    if (!text) return <> </>;
    const content = <CodeLine text={text} file={file ?? ""} />;
    return strike ? <span className="line-through decoration-[#ff2e3f]/60">{content}</span> : content;
  }
  // Split the line into segments: each is either a marked range or an unmarked range.
  const segments: Array<{ text: string; op: CharMark["op"] | null }> = [];
  const at = new Map<number, CharMark["op"]>();
  for (const m of marks) for (let i = m.start; i < m.start + m.length; i += 1) at.set(i, m.op);
  let run = "";
  let runOp: CharMark["op"] | null = null;
  for (let i = 0; i < text.length; i += 1) {
    const op = at.get(i) ?? null;
    if (op !== runOp) {
      if (run) segments.push({ text: run, op: runOp });
      run = "";
      runOp = op;
    }
    run += text[i];
  }
  if (run) segments.push({ text: run, op: runOp });

  return (
    <span className={strike ? "line-through decoration-[#ff2e3f]/60" : undefined}>
      {segments.map((seg, i) => {
        if (!seg.op) {
          // Unchanged text: syntax-coloured, no overlay.
          return <CodeLine key={i} text={seg.text} file={file ?? ""} />;
        }
        // Marked text: syntax-coloured underneath, tinted overlay on top.
        return (
          <span
            key={i}
            data-char={seg.op}
            className={cn(
              "relative rounded-[2px]",
              seg.op === "ins"
                ? "bg-[#07c480]/25"
                : "bg-[#ff2e3f]/25 line-through decoration-[#ff2e3f]/60",
            )}
          >
            <CodeLine text={seg.text} file={file ?? ""} />
          </span>
        );
      })}
    </span>
  );
}

/**
 * One line that carries both halves of an edit: unchanged characters once, deleted characters
 * struck, inserted characters tinted. This is the single-column equivalent of the two panes —
 * the reader sees exactly which characters left and which arrived without losing either.
 */
function InlineDiff({ before, after, file }: { before: string; after: string; file?: string }): React.ReactElement {
  const a = Array.from(before), b = Array.from(after);
  const m = a.length, n = b.length;
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const parts: Array<{ text: string; op: "same" | "del" | "ins" }> = [];
  const push = (op: "same" | "del" | "ins", ch: string) => {
    const last = parts[parts.length - 1];
    if (last && last.op === op) last.text += ch;
    else parts.push({ text: ch, op });
  };
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { push("same", a[i]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { push("del", a[i++]); }
    else { push("ins", b[j++]); }
  }
  while (i < m) push("del", a[i++]);
  while (j < n) push("ins", b[j++]);
  return (
    <span>
      {parts.map((p, k) =>
        p.op === "same" ? (
          <CodeLine key={k} text={p.text} file={file ?? ""} />
        ) : (
          <span
            key={k}
            data-inline-op={p.op}
            className={cn(
              "relative rounded-[2px]",
              p.op === "ins" ? "bg-[#07c480]/25" : "bg-[#ff2e3f]/25 line-through decoration-[#ff2e3f]/70",
            )}
          >
            <CodeLine text={p.text} file={file ?? ""} />
          </span>
        ),
      )}
    </span>
  );
}

/**
 * The gutter, in pixels. Fixed on purpose: every row's body starts at the same x, so a row that
 * carries an annotation (`⇅ 2 → 10`, `◆ fn`) does not push its text sideways. The earlier version
 * put those labels inline, and on a file with many moves every shifted row read as mis-indented.
 */
const NUMBER_W = 44;
const MARK_W = 16;
/** The original line number sits immediately before the move symbol — compact, not a wide span. */
const MOVE_W = 30;

/** `2–10` / `6-10` → its two ends, so the gutter can show `2 → 10`. */
function moveEnds(span?: string): [string, string] | null {
  if (!span) return null;
  const parts = span.split(/[–\-]/).map((x) => x.trim()).filter(Boolean);
  if (parts.length === 0) return null;
  if (parts.length === 1) return [parts[0], parts[0]];
  return [parts[0], parts[parts.length - 1]];
}

/**
 * The move indicator: just the original line number, right-aligned in the gutter.
 *
 * The user said: "移场景其实只需要渲染一个原行位置即可，其他都可以删了". The row's own line
 * number (in the number column) already says where it IS now; the only missing fact is where it
 * CAME FROM. One number, right-aligned, in violet — that's all the gutter needs for a move.
 */
function MoveCell({ span }: { span?: string }): React.ReactElement {
  const ends = moveEnds(span);
  if (!ends) return <div className="select-none" style={{ width: MOVE_W }} />;
  const from = ends[0];
  return (
    <div
      className="flex select-none items-center justify-end pr-1 text-[10px] tabular-nums text-[#a78bfa]"
      style={{ width: MOVE_W }}
      data-move-cell={from}
      title={`原行 ${from}`}
    >
      {from}
    </div>
  );
}

/**
 * Optional ticks, for a client that commits a selection.
 *
 * The website passes nothing and the view is exactly as it was; a review client
 * passes `selection` and `onToggle`, and each row gains a 13px box on its left,
 * drawn in the reference client's style.
 */
export interface UnifiedTicks {
  /** Lines that are out of the commit, by side — the same set the other layout uses. */
  excluded?: Excluded;
  /** Toggle a whole change block. */
  onToggleBlock?: (block: RowBlock) => void;
}

/** How a line that is wider than the pane is drawn. */
export interface Wrap {
  /** `false` keeps one line to one row, scrolled sideways. Absent means wrap. */
  wrap?: boolean;
}

const EMPTY: Excluded = { removed: new Set(), added: new Set() };


/** A unified row block in the shape the caller's handler takes. */
function toBlock(b: RowBlock): RowBlock {
  // The caller reads the line numbers off `rows`, so they have to survive.
  return {
    id: b.id,
    rows: b.rows.map((r) => ({ key: r.key, kind: r.kind, oldLine: r.oldLine ?? null, line: r.line ?? null })),
  };
}

/** Whether one unified row has a line that is out of the commit. */
function rowExcluded(r: UnifiedRow, excluded: Excluded): boolean {
  if (r.oldLine != null && excluded.removed.has(r.oldLine)) return true;
  if (r.line != null && excluded.added.has(r.line)) return true;
  return false;
}

export function UnifiedCodeView({
  rows,
  file,
  ticks,
  wrap,
  blame,
}: {
  rows: UnifiedRow[];
  file?: string;
  ticks?: UnifiedTicks;
  wrap?: "wrap" | "nowrap";
  /** One blamed line, as `git blame` reports it. */
  blame?: Array<{ line: number; author: string; date: string }> | null;
}): React.ReactElement {
  // Blocks come from the shared rule, the same one the two-column view calls.
  // One map for the whole file: `find` per row is quadratic, and blame runs for
  // every line of it.
  const blameAt = React.useMemo(() => {
    const map = new Map<number, { author: string; date: string }>();
    for (const b of blame ?? []) map.set(b.line, b);
    return map;
  }, [blame]);

  const { blockAtRow, blocks } = React.useMemo(() => {
    const byKey = new Map<string, RowBlock>();
    const list = groupRows(rows);
    for (const b of list) for (const r of b.rows) byKey.set(r.key, b);
    return { blockAtRow: byKey, blocks: list };
  }, [rows]);

  // Only this half is affected by a tick.
  const stateOf = React.useMemo(() => {
    const states = new Map<string, BlockState>();
    const ex = ticks?.excluded ?? EMPTY;
    for (const b of blocks) states.set(b.id, rowsState(b.rows, ex));
    return states;
  }, [blocks, ticks?.excluded]);

  return (
    <div
      className="h-full overflow-auto font-mono text-[12.5px] leading-[1.6]"
      data-testid="unified-code"
      data-file={file}
    >
      {rows.map((r) => {
        // The block this row belongs to, from the same module the two-column
        // view uses, so both layouts draw the same boundaries.
        const block = ticks ? blockAtRow.get(r.key) : undefined;
        const blockFirstKey = block?.rows[0]?.key;
        const state: BlockState = block ? (stateOf.get(block.id) ?? "on") : "on";
        const excludedHere = ticks ? rowExcluded(r, ticks.excluded ?? EMPTY) : false;
        const tone =
          r.kind === "insert" || r.kind === "extracted"
            ? "bg-[#07c480]/10"
            : r.kind === "delete"
              ? "bg-[#ff2e3f]/10"
              : r.kind === "edit"
                ? "bg-[#009fff]/10"
              : r.kind === "move"
                ? "bg-[#a78bfa]/10"
              : r.kind === "move-edit"
                ? "bg-[#a78bfa]/10 bg-[#009fff]/5"
              : r.kind === "renamed"
                ? "bg-[#f59e0b]/10"
              : r.kind === "inlined"
                ? "bg-[#06b6d4]/10"
                : "";
        const mark = r.kind === "insert" || r.kind === "extracted" ? "+" : r.kind === "delete" ? "−" : r.kind === "edit" || r.kind === "renamed" ? "~" : r.kind === "move" || r.kind === "move-edit" ? "⇅" : r.kind === "inlined" ? "↙" : " ";
        const markTone =
          r.kind === "insert" || r.kind === "extracted"
            ? "text-[#07c480]"
            : r.kind === "delete"
              ? "text-[#ff2e3f]"
              : r.kind === "edit" || r.kind === "move-edit"
                ? "text-[#009fff]"
              : r.kind === "move"
                ? "text-[#a78bfa]"
              : r.kind === "renamed"
                ? "text-[#f59e0b]"
              : r.kind === "inlined"
                ? "text-[#06b6d4]"
                : "text-slate-700";
        return (
          <div
            key={r.key}
            className={cn(
              "flex items-stretch",
              // A change that is not ticked is dimmed: the tick has to show on the
              // row it belongs to, or the control is the only thing that changes.
              tone,
              // Dimmed and desaturated: `opacity` alone left a green row looking green.
              ticks && r.kind !== "context" && excludedHere && "!bg-transparent opacity-40 saturate-0 line-through decoration-slate-600",
            )}
            data-kind={r.kind}
            data-key={r.key}
          >
            {ticks ? (
              <div
                className="flex shrink-0 cursor-pointer items-center justify-center"
                style={{ width: 22 }}
                onClick={(e) => {
                  // The box is drawn once per block, but the whole column takes
                  // the click: a row without a visible box still toggles its block.
                  if (!block) return;
                  e.stopPropagation();
                  ticks.onToggleBlock?.(toBlock(block));
                }}
                title={state === "on" ? "整块不进提交" : "整块进提交"}
              >
                {block && blockFirstKey === r.key ? (
                  <span className={"rd-box " + state} aria-pressed={state === "on"}>
                    {state === "on" ? "✓" : state === "part" ? "–" : ""}
                  </span>
                ) : null}
              </div>
            ) : null}
            {blame ? (
              <div className="flex w-[46px] shrink-0 select-none items-center justify-end pr-1 text-[10px]">
                {(() => {
                  const b = r.line != null ? blameAt.get(r.line) : undefined;
                  return b ? (
                    <span
                      className="rounded px-1 py-px"
                      title={`${b.author} · ${b.date}`}
                      style={{ background: colourFor(b.author) + "33", color: colourFor(b.author) }}
                    >
                      {initials(b.author)}
                    </span>
                  ) : null;
                })()}
              </div>
            ) : null}
            <div
              className="shrink-0 select-none border-r border-line/40 px-2 text-right text-[11px] text-slate-600"
              style={{ width: NUMBER_W }}
            >
              {r.line ?? ""}
            </div>
            <MoveCell span={r.movedFrom} />
            <div className={cn("shrink-0 select-none text-center text-[11px]", markTone)} style={{ width: MARK_W }}>
              {mark}
            </div>
            {/* `min-w-0` + no shrink on the body's own indentation: the text column starts at the
                same x on every row, whatever the gutter holds. */}
            <div className="min-w-0 flex-1 py-0 pr-3" style={{ whiteSpace: wrap === "nowrap" ? "pre" : "pre-wrap", overflowWrap: "anywhere" }}>
              {/* Edit rows: show the new text with inline marks. The deleted characters are
                  conveyed by the green highlights on the new text — the reader sees what changed
                  without the redundancy of the full old line. This matches sem-jiff's right column,
                  which is the closest single-column equivalent. Delete rows get strikethrough on
                  the whole line because there IS no new text to show. */}
              {r.oldText != null && r.oldText !== r.text ? (
                <InlineDiff before={r.oldText} after={r.text} file={file} />
              ) : (
                <RowText text={r.text} marks={r.marks} file={file} strike={r.kind === "delete"} />
              )}
              {r.annotation ? <span className="ml-3 select-none text-[10.5px] text-slate-500">{r.annotation}</span> : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}

/**
 * Name the declarations a code comparison touched, so the one-column view can mark the lines that
 * are a STRUCTURAL change rather than a text edit.
 *
 * The AST view already knows this; the single column would otherwise lose it, which is what made
 * the earlier unified view feel like a plain line diff.
 */
export function symbolMarksOf(hunks: SemHunkLike[]): Map<number, string> {
  const out = new Map<number, string>();
  const DECL = /(?:^|\s)(?:export\s+)?(?:async\s+)?(?:function|class|interface|type|const|let|def|fn|struct|enum|impl|func)\s+([A-Za-z_$][\w$]*)/;
  for (const h of hunks) {
    if (h.operation !== "update" && h.operation !== "insert" && h.operation !== "rename") continue;
    for (const l of h.lines) {
      if (l.newNo == null) continue;
      // `ctx` is a line the hunk merely shows the surroundings of.
      if (l.kind === "ctx" || l.kind === "equal") continue;
      const m = DECL.exec(l.text);
      if (m) out.set(l.newNo, m[1]);
    }
  }
  return out;
}

interface SemHunkLike {
  operation: "insert" | "delete" | "update" | "move" | "reformatted" | "renamed" | "rename";
  lines: Array<{ kind: string; oldNo: number | null; newNo: number | null; text: string }>;
}