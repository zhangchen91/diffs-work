/**
 * Which view to render for a comparison, and how.
 *
 * This block existed twice — once in the website's studio and once in the local viewer's — and the
 * copies disagreed: the local one had no PDF branch, no Word or slides, no syntax view and no
 * mode switch, so the same pair looked different depending on which app showed it. It is one
 * component now, and each app decides only what data to hand it.
 */
import * as React from "react";
import { HunkView } from "./hunk-view";
import { RichHunkView, type RichHunk, type RichLine } from "./hunk-view";
import { XlsxDiffView } from "./xlsx-view";
import { PdfDiffView } from "./pdf-view";
import { DocxFlowView } from "./docx-flow";
import { PptxDeckView } from "./pptx-deck";
import { SemanticDiffView, type SemDiffResult, type SemMove } from "./semantic-view";
import { PierreSplitView } from "./pierre-split";
import { UnifiedCodeView, toUnifiedRows, symbolMarksOf } from "./unified-code";
import { alignSplitRows, charMarks, wordDiffMarks } from "../lib/pierre-model";
import { rowsState, groupRows, type RowBlock, type Excluded } from "../lib/change-blocks";
import { initTreeSitter, detectSemantics, type AstDetectionResult } from "../lib/ast/tree-sitter-detect";
import { AstDiffView, type AstDiffResult } from "./ast-view";
import { OpcRevisionList } from "./rust-views";
import { rustToHunks } from "./rust-views";
import type { CodeFromRust, OpcFromRust } from "./rust-types";
import type { PdfDiff } from "@diffs/core-pdf";
import type { WorkbookDiff } from "@diffs/core-xlsx";
import { cn } from "../lib/cn";

export type ViewMode = "semantic" | "ast" | "unified";

/** after-side line number → the move block that placed it there */
export function moveIndex(moves: SemMove[]): Map<number, SemMove> {
  const m = new Map<number, SemMove>();
  for (const b of moves ?? []) for (let n = b.toStart; n <= b.toEnd; n += 1) m.set(n, b);
  return m;
}

export interface DiffPaneProps {
  runId: number;
  mode: ViewMode;
  /** old and new side by side */
  twoPane: boolean;
  /** the fixed-height frame that page-based viewers need */
  needsPaneFrame: boolean;
  file?: string;

  sem?: SemDiffResult | null;
  ast?: AstDiffResult | null;
  rust?: CodeFromRust | null;
  /** the TypeScript line diff, when no kernel result exists */
  result?: unknown;
  code?: { hunks: RichHunk[] } | null;
  markdown?: { hunks: RichHunk[] } | null;
  xlsx?: { diff: WorkbookDiff } | null;
  pdf?: PdfDiff | null;
  opc?: { kind: "docx" | "pptx"; result: OpcFromRust } | null;
  isDocx?: boolean;
  oldBytes?: ArrayBuffer;
  newBytes?: ArrayBuffer;
  beforeText?: string;
  afterText?: string;
  /** an older renderer for markdown/code that carries its own hunks */
  rich?: {
    kind: "code" | "markdown";
    name?: string;
    rust?: CodeFromRust | null;
    code?: { hunks: RichHunk[] } | null;
    md?: { hunks: RichHunk[] } | null;
  } | null;
}

/**
 * Convert the kernel's semantic diff result into the RichHunk shape the code-block table renders.
 *
 * Each semantic hunk (an insert, delete, update, or move) becomes one RichHunk whose header names
 * the operation and the line range. The lines keep their old/new numbers and carry inline segments
 * for word-level highlighting. Rows are emitted in file order (sorted by new-line number, with
 * deletions anchored at their old position), so the reader sees the document as it reads — not
 * grouped by operation type, which is what made the earlier view jump around.
 */
/**
 * A semantic result as the row model every renderer already takes.
 *
 * Exported so a shell that draws its own pane gets the same move/reformat
 * detection the website does: a block that only moved is a `move` row here,
 * not a delete and an insert, which is the difference between reading a
 * refactor and reading a rewrite.
 */
export function semToRichHunks(sem: SemDiffResult): RichHunk[] {
  const OP_LABEL: Record<string, string> = {
    insert: "增", delete: "删", update: "改", move: "移", reformatted: "格式", renamed: "重命名",
  };

  interface TaggedLine {
    kind: RichLine["kind"];
    oldLine: number | null;
    newLine: number | null;
    text: string;
    inline?: RichLine["inline"];
    op: string;
    sortKey: number;
  }

  // Flatten all semantic lines, deduplicating by exact (oldNo, newNo) position.
  const seen = new Set<string>();
  const all: TaggedLine[] = [];
  for (const h of sem.hunks) {
    for (const l of h.lines) {
      const kind: RichLine["kind"] =
        l.kind === "ins" ? "insert" :
        l.kind === "del" ? "delete" :
        l.kind === "upd-ins" ? "insert" :
        l.kind === "upd-del" ? "delete" :
        l.kind === "move" ? "move" :
        "equal";
      const posKey = `${l.oldNo ?? "x"}:${l.newNo ?? "x"}`;
      if (seen.has(posKey) && l.kind === "ctx") continue;
      seen.add(posKey);
      const sortKey = l.newNo ?? l.oldNo ?? 0;
      all.push({
        kind,
        oldLine: l.oldNo,
        newLine: l.newNo,
        text: l.text,
        inline: l.segments?.map((seg) => ({
          op: seg.op === "ins" ? "insert" as const : seg.op === "del" ? "delete" as const : "equal" as const,
          text: seg.text,
        })),
        op: h.operation,
        sortKey,
      });
    }
  }
  all.sort((a, b) => a.sortKey - b.sortKey || (a.oldLine ?? 0) - (b.oldLine ?? 0));

  // Group by proximity: any two change lines within 4 rows of each other go in the same hunk,
  // regardless of operation type. This merges overlapping kernel hunks (e.g. a move that contains
  // an update) into one visual block, which is what the user's screenshot shows.
  const hunks: RichHunk[] = [];
  let current: TaggedLine[] = [];
  let lastChangeSortKey = -Infinity;
  for (const l of all) {
    if (l.kind !== "equal") {
      // If this change is more than 4 rows from the last change, start a new hunk.
      if (current.length > 0 && l.sortKey - lastChangeSortKey > 4) {
        hunks.push(buildSemHunk(current, OP_LABEL));
        current = [];
      }
      lastChangeSortKey = l.sortKey;
      current.push(l);
    } else {
      // Context line: include if within 3 lines of the nearest change.
      if (current.length > 0 && Math.abs(l.sortKey - lastChangeSortKey) <= 3) {
        current.push(l);
      }
    }
  }
  if (current.some((x) => x.kind !== "equal")) {
    hunks.push(buildSemHunk(current, OP_LABEL));
  }
  return hunks;
}

function buildSemHunk(
  lines: Array<{ kind: RichLine["kind"]; oldLine: number | null; newLine: number | null; text: string; inline?: RichLine["inline"]; op: string; sortKey: number }>,
  labels: Record<string, string>,
): RichHunk {
  const ops = [...new Set(lines.filter((l) => l.kind !== "equal").map((l) => l.op))];
  const label = ops.length === 1 ? (labels[ops[0]] ?? ops[0]) : ops.map((o) => labels[o] ?? o).join("·");
  const oldRange = lines.filter((l) => l.oldLine != null).map((l) => l.oldLine!);
  const newRange = lines.filter((l) => l.newLine != null).map((l) => l.newLine!);
  const oldStart = oldRange.length ? Math.min(...oldRange) : null;
  const oldEnd = oldRange.length ? Math.max(...oldRange) : null;
  const newStart = newRange.length ? Math.min(...newRange) : null;
  const newEnd = newRange.length ? Math.max(...newRange) : null;
  const parts: string[] = [label];
  if (oldStart != null) parts.push(`旧 ${oldStart}${oldEnd !== oldStart ? `-${oldEnd}` : ""}`);
  if (newStart != null) parts.push(`新 ${newStart}${newEnd !== newStart ? `-${newEnd}` : ""}`);
  return {
    header: parts.join(" · "),
    lines: lines.map((l) => ({
      kind: l.kind,
      oldLine: l.oldLine,
      newLine: l.newLine,
      text: l.text,
      inline: l.inline,
    })),
  };
}


/**
 * The two-pane code view, built on the Pierre model.
 *
 * It turns the kernel's semantic hunks into aligned rows once (the model is a pure function), then
 * hands the rows, the per-side word marks and the connector list to the renderer. The wrapper
 * exists so `DiffPane` does not have to know the model's shape — and so the browser extension and
 * the plugins can reuse the same conversion by importing the model directly.
 */
/**
 * The site's two-column view — rows from `alignSplitRows`, drawn by
 * `PierreSplitView`, with a tree-sitter pass that refines the row kinds when it
 * is available. Exported so a client with its own chrome can mount exactly this.
 */
export function SemanticSplitPierre({
  sem,
  file,
  beforeText,
  afterText,
  ticks,
  wrap,
  blame,
}: {
  sem: SemDiffResult;
  file: string;
  beforeText?: string;
  afterText?: string;
  ticks?: {
    excluded?: Excluded;
    onToggleBlock?: (block: RowBlock) => void;
  };
  wrap?: "wrap" | "nowrap";
  /** One blamed line, as `git blame` reports it. */
  blame?: Array<{ line: number; author: string; date: string }> | null;
}): React.ReactElement {
  const { rows: baseRows, connectors: baseConnectors, folds: baseFolds } = React.useMemo(() => alignSplitRows(sem.hunks as never), [sem]);
  
  // Tree-sitter based semantic detection (async, overrides heuristic passes)
  const [astResult, setAstResult] = React.useState<AstDetectionResult | null>(null);
  React.useEffect(() => {
    if (!beforeText || !afterText) return;
    let cancelled = false;
    (async () => {
      const ok = await initTreeSitter();
      if (!ok || cancelled) return;
      const result = detectSemantics(beforeText, afterText);
      if (!cancelled && result) setAstResult(result);
    })();
    return () => { cancelled = true; };
  }, [beforeText, afterText]);
  
  // Apply tree-sitter results to override heuristic row types
  const { rows: alignedRows, connectors: alignedConnectors, folds } = React.useMemo(() => {
    if (!astResult) return { rows: baseRows, connectors: baseConnectors, folds: baseFolds };
    
    const rows = [...baseRows];
    
    // Apply extracted detection
    for (const ext of astResult.extracted) {
      for (const r of rows) {
        if (r.right?.line != null && r.right.line >= ext.newStartLine && 
            r.right.line < ext.newStartLine + 20 && // rough body extent
            (r.type === "add" || r.type === "move" || r.type === "inlined")) {
          const idx = rows.indexOf(r);
          rows[idx] = { ...r, type: "extracted" };
        }
      }
    }
    
    // Apply inlined detection
    for (const inl of astResult.inlined) {
      for (const line of inl.newLines) {
        const r = rows.find(row => row.right?.line === line);
        if (r && (r.type === "add" || r.type === "move")) {
          const idx = rows.indexOf(r);
          rows[idx] = { ...r, type: "inlined" };
        }
      }
    }
    
    // Apply renamed detection
    for (const ren of astResult.renamed) {
      for (const line of ren.lines) {
        const r = rows.find(row => row.right?.line === line);
        if (r && (r.type === "edit" || r.type === "move-edit")) {
          const idx = rows.indexOf(r);
          rows[idx] = { ...r, type: "renamed" };
        }
      }
    }
    
    return { rows, connectors: baseConnectors, folds: baseFolds };
  }, [baseRows, baseConnectors, baseFolds, astResult]);
  const { oldMarks: alignedOldMarks, newMarks: alignedNewMarks } = React.useMemo(() => {
    const o = new Map<string, ReturnType<typeof charMarks>["old"]>();
    const n = new Map<string, ReturnType<typeof charMarks>["new"]>();
    // The row's own key is the only stable id: it is built from the pair's numbers, which differ
    // between an edit (old and new) and a pure insertion (new only). Deriving the key from the line
    // instead — `e{oldNo}:{newNo}` — never matched an `upd-ins`, whose `oldNo` is null, so every
    // word-level mark was dropped and the two-column view lost its inline highlighting entirely.
    const rowForNew = new Map<number, string>();
    const rowForOld = new Map<number, string>();
    for (const r of alignedRows) {
      if (r.right) rowForNew.set(r.right.line, r.key);
      if (r.left) rowForOld.set(r.left.line, r.key);
    }
    // A row the kernel described with segments is authoritative even when one side has no
    // marks (a pure insertion has an all-`same` deletion half). The old fallback treated an
    // empty side as missing and invented a diff, which struck whole calls in the Python and
    // Lua samples. Remember those rows and keep the fallback for segment-less pairs only.
    const segmented = new Set<string>();
    for (const h of sem.hunks as never as Array<{ lines: Array<{ kind: string; oldNo: number | null; newNo: number | null; segments?: unknown }> }>) {
      for (const l of h.lines) {
        if (!l.segments) continue;
        const marks = charMarks(l.segments as never);
        if ((l.kind === "upd-ins" || l.kind === "ins") && l.newNo != null) {
          const key = rowForNew.get(l.newNo);
          if (key) {
            segmented.add(key);
            if (marks.new.length) n.set(key, marks.new);
          }
        }
        if ((l.kind === "upd-del" || l.kind === "del") && l.oldNo != null) {
          const key = rowForOld.get(l.oldNo);
          if (key) {
            segmented.add(key);
            if (marks.old.length) o.set(key, marks.old);
          }
        }
      }
    }
    // Ghost marks: extraction can reuse a source line's left half while the call site keeps
    // its replacement on the right. Diff against the remembered counterpart so both halves
    // still show the precise edit (`0` struck, `sumItems(...)` tinted).
    for (const r of alignedRows) {
      if (r.markFrom != null && r.right) {
        const wm = wordDiffMarks(r.markFrom, r.right.text);
        if (wm.new.length) n.set(r.key, wm.new);
      }
      if (r.replacedBy != null && r.left) {
        const wm = wordDiffMarks(r.left.text, r.replacedBy);
        if (wm.old.length) o.set(r.key, wm.old);
      }
    }
    // For rows with no kernel segments at all, diff the two texts to get inline marks.
    for (const r of alignedRows) {
      if (segmented.has(r.key)) continue;
      if ((r.type === "edit" || r.type === "move-edit" || r.type === "renamed") && r.left && r.right) {
        const wm = wordDiffMarks(r.left.text, r.right.text);
        if (wm.old.length) o.set(r.key, wm.old);
        if (wm.new.length) n.set(r.key, wm.new);
      }
    }
    return { oldMarks: o, newMarks: n };
  }, [sem, alignedRows]);
  return <PierreSplitView rows={alignedRows} connectors={alignedConnectors} folds={folds} oldMarks={alignedOldMarks} newMarks={alignedNewMarks} file={file} ticks={ticks} wrap={wrap} blame={blame} />;
}

/**
 * The one-pane code view over the kernel's semantic result.
 *
 * The two-column model does the pairing; `toUnifiedRows` folds it to one column keeping the new
 * file as the spine, and `symbolMarksOf` adds the AST-level names so a declaration change is not
 * just another tinted line.
 */
/**
 * The one-column semantic view — what the site shows by default.
 *
 * Exported so a client with its own chrome can mount exactly this rather than a
 * lookalike; `ticks` is optional and the website passes nothing.
 */
export function UnifiedSemanticView({
  sem,
  file,
  ticks,
  wrap,
  blame,
}: {
  sem: SemDiffResult;
  file: string;
  ticks?: { excluded?: Excluded; onToggleBlock?: (block: RowBlock) => void };
  wrap?: "wrap" | "nowrap";
  blame?: Array<{ line: number; author: string; date: string }> | null;
}): React.ReactElement {
  const { rows, connectors } = React.useMemo(() => alignSplitRows(sem.hunks as never), [sem]);
  const { marks, oldMarks, symbols } = React.useMemo(() => {
    // Keep the two sides' marks separate: offsets into the old text are meaningless against the
    // new text. The unified renderer combines them into one inline old→new diff.
    const m = new Map<string, ReturnType<typeof charMarks>["new"]>();
    const om = new Map<string, ReturnType<typeof charMarks>["old"]>();
    const rowForNew = new Map<number, string>();
    const rowForOld = new Map<number, string>();
    for (const r of rows) {
      if (r.right) rowForNew.set(r.right.line, r.key);
      if (r.left) rowForOld.set(r.left.line, r.key);
    }
    for (const h of sem.hunks as never as Array<{ lines: Array<{ kind: string; oldNo: number | null; newNo: number | null; segments?: unknown }> }>) {
      for (const l of h.lines) {
        if (!l.segments) continue;
        const c = charMarks(l.segments as never);
        if ((l.kind === "upd-ins" || l.kind === "ins") && l.newNo != null) {
          const key = rowForNew.get(l.newNo);
          if (key && c.new.length) m.set(key, c.new);
        }
        if ((l.kind === "del" || l.kind === "upd-del") && l.oldNo != null) {
          const key = rowForOld.get(l.oldNo);
          if (key && c.old.length) om.set(key, c.old);
        }
      }
    }
    // Segment-less edits get a char-level fallback from the row's two texts.
    const segmented = new Set<string>([...m.keys(), ...om.keys()]);
    for (const r of rows) {
      if (segmented.has(r.key) || !r.left || !r.right) continue;
      if (r.type !== "edit" && r.type !== "move-edit" && r.type !== "renamed") continue;
      const wm = wordDiffMarks(r.left.text, r.right.text);
      if (wm.old.length) om.set(r.key, wm.old);
      if (wm.new.length) m.set(r.key, wm.new);
    }
    return { marks: m, oldMarks: om, symbols: symbolMarksOf(sem.hunks as never) };
  }, [sem, rows]);
  const unified = React.useMemo(() => toUnifiedRows(rows, connectors, marks, oldMarks), [rows, connectors, marks, oldMarks]);
  const withSymbols = React.useMemo(
    () => unified.map((r) => (r.line != null && symbols.has(r.line) ? { ...r, symbol: symbols.get(r.line) } : r)),
    [unified, symbols],
  );
  return <UnifiedCodeView rows={withSymbols} file={file} ticks={ticks} wrap={wrap} blame={blame} />;
}

export function DiffPane(p: DiffPaneProps): React.ReactElement {
  const sem = p.sem ?? null;
  const ast = p.ast ?? null;
  const opc = p.opc ?? null;
  // A page-shaped family (Word, slides, PDF) is laid out by CompareShell, which fills its frame
  // and decides for itself where the two panes and the change list sit. It must be given the
  // whole height, whatever `mode` the toolbar is on — the old dispatch only reached the Word and
  // slide branches when no semantic result existed, so switching views made them disappear.
  const pageView =
    p.pdf && p.oldBytes && p.newBytes
      ? { el: <PdfDiffView key={p.runId} diff={p.pdf} oldBytes={p.oldBytes} newBytes={p.newBytes} sideBySide={p.twoPane} /> }
      : p.isDocx && opc
        ? {
            el: (
              // Built from the kernel's own revision list; the editor-grade renderer that used to
              // sit here weighed 31 MB to lay out pages, and reviewing two versions only needs the
              // paragraphs in order with the changes marked.
              <DocxFlowView
                split={p.twoPane}
                changes={opc.result.revisions as never}
                paragraphs={(opc.result as { paragraphs?: string[] }).paragraphs ?? []}
                oldParagraphs={(opc.result as { oldParagraphs?: string[] }).oldParagraphs ?? []}
              />
            ),
          }
        : opc && opc.kind === "pptx"
          ? {
              el: (
                <PptxDeckView
                  sideBySide={p.twoPane}
                  revisions={opc.result.revisions as never}
                  slides={(opc.result as { slides?: number }).slides ?? 0}
                  containers={(opc.result as { containers?: never }).containers ?? []}
                />
              ),
            }
          : null;

  const framed = pageView != null || p.needsPaneFrame;
  return (
    <div className={cn(pageView ? "bg-slate-900/40" : "bg-panel/40", framed ? "h-[min(72vh,760px)] min-h-[420px]" : "h-[70vh] min-h-[320px]")} data-testid="diff-pane-frame">
      <div className="flex h-full min-h-0">
        <div className={cn("min-w-0 flex-1", pageView ? "flex min-h-0 flex-col overflow-hidden" : "overflow-auto")}>
          {pageView ? (
            pageView.el
          ) : sem && p.twoPane ? (
            // Two panes, drawn to Pierre's contract: rows paired line by line, word marks as
            // character ranges, and a connector band in the gutter wherever a block moved.
            <SemanticSplitPierre key={`ps-${p.runId}`} sem={sem} file={p.file ?? ""} beforeText={p.beforeText} afterText={p.afterText} />
          ) : sem && p.mode === "semantic" ? (
            // "按语法" mode (one pane): the semantic view with its own grouping.
            <SemanticDiffView
              key={`sem-${p.runId}`}
              result={sem}
              moveToLine={moveIndex(sem.moveBlocks)}
              file={p.file ?? ""}
              split={p.twoPane}
            />
          ) : p.mode === "ast" && ast && p.beforeText && p.afterText ? (
            // "按行" mode: the AST structural view.
            <AstDiffView result={ast} beforeText={p.beforeText} afterText={p.afterText} />
          ) : sem ? (
            // One pane (the default): the new file leads, one row per line, with word marks,
            // move origins and AST-level symbols in place.
            <UnifiedSemanticView key={`uv-${p.runId}`} sem={sem} file={p.file ?? ""} />
          ) : p.mode === "unified" && p.rich?.kind === "code" && p.rich.rust ? (
            <RichHunkView key={`u-${p.runId}`} hunks={rustToHunks(p.rich.rust)} doc="code" file={p.rich.name ?? ""} />
          ) : p.mode === "unified" && p.rich?.kind === "code" && p.rich.code ? (
            <RichHunkView key={`u-${p.runId}`} hunks={p.rich.code.hunks} doc="code" file={p.rich.name ?? ""} />
          ) : p.mode === "unified" && p.rich?.kind === "markdown" && p.rich.md ? (
            <RichHunkView key={`u-${p.runId}`} hunks={p.rich.md.hunks} doc="md" />
          ) : opc ? (
            <OpcRevisionList result={opc.result} />
          ) : p.xlsx ? (
            <XlsxDiffView key={p.runId} diff={p.xlsx.diff} />
          ) : p.rust ? (
            <RichHunkView key={p.runId} hunks={rustToHunks(p.rust)} doc="code" file={p.file ?? ""} />
          ) : p.result ? (
            <HunkView result={p.result as never} />
          ) : null}
        </div>
      </div>
    </div>
  );
}
