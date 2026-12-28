import * as React from "react";
import { ChevronLeft, ChevronRight, Loader2, ScanLine } from "lucide-react";
import type { PdfDiff, PdfRow } from "@diffs/core-pdf";
import { loadPdfjs } from "@diffs/engine-bundle";
import { cn } from "../lib/cn";
import { REGION_TONE } from "../lib/revision-tone";
import { Badge } from "../lib/primitives";
import { CompareShell, CompareNav, NavRow } from "./compare-shell";
import { useI18n } from "@diffs/i18n";

const OP_CLASS: Record<string, string> = {
  added: REGION_TONE.insert + " text-emerald-200",
  removed: REGION_TONE.delete + " text-red-200",
  changed: REGION_TONE.change + " text-amber-200",
  // A move is neither: the words are the same, only their place changed.
  moved: "bg-violet-500/[0.14] text-violet-200",
};
const OP_KEY: Record<string, string> = {
  added: "pdf.op.added",
  removed: "pdf.op.removed",
  changed: "pdf.op.changed",
  moved: "pdf.op.moved",
};

const SCALE = 1.35;

/**
 * PDF diff: the pages rendered with pdf.js, the changed lines boxed at their real coordinates.
 *
 * The change boxes were always drawn — but only on the new file, so "side by side" could not
 * show what a page used to say. The old file is now rendered too, the two pages of the same
 * number sit level, and each side carries the boxes that belong to it: red where the old page
 * lost text, green where the new one gained it, amber where a line was edited.
 */
export function PdfDiffView({
  diff,
  newBytes,
  oldBytes,
  sideBySide: _sideBySide,
}: {
  /** Accepted for the shared `pageView` call site; a PDF always draws both pages. */
  sideBySide?: boolean;
  diff: PdfDiff;
  newBytes: ArrayBuffer;
  oldBytes: ArrayBuffer;
}): React.ReactElement {
  const { t } = useI18n();
  const [page, setPage] = React.useState(1);
  const [activeIdx, setActiveIdx] = React.useState(-1);

  const changes = React.useMemo(() => diff.rows.filter((r) => r.op !== "equal"), [diff]);
  const pageChanges = React.useMemo(() => changes.filter((r) => r.page === page), [changes, page]);

  // first changed page is where the reader wants to land
  React.useEffect(() => {
    const first = changes[0];
    if (first) setPage(first.page);
  }, [changes]);

  const focus = (idx: number) => {
    const r = changes[idx];
    if (!r) return;
    setActiveIdx(idx);
    setPage(r.page);
  };
  const step = (d: number) => {
    if (!changes.length) return;
    focus((activeIdx + d + changes.length) % changes.length);
  };

  /** the boxes that belong to one side of the current page */
  const boxesFor = (side: "old" | "new"): PdfRow[] =>
    pageChanges.filter((r) => {
      // A moved clause is boxed on BOTH pages: the point of the annotation is that the same words
      // now sit somewhere else, and one box alone would only show half of that.
      if (r.op === "moved") return true;
      if (side === "new") return r.op === "added" || r.op === "changed";
      return r.op === "removed" || r.op === "changed";
    });

  /**
   * The rows the OLD page marks, in NEW-page order.
   *
   * The kernel reports a moved or reworded clause at its position in each document, and those
   * positions differ; sorting each pane on its own put the pairs on different visual lines, so
   * the left box no longer sat level with the right one. Walking `diff.rows` — which already
   * pairs them — keeps the two pages level.
   */
  const oldRowsInOrder = React.useMemo(() => {
    const out: PdfRow[] = [];
    for (const r of diff.rows) {
      if (!r.old) continue;
      // Moved rows must appear on the old side too — without them the violet cover layer has
      // nothing to draw on, which is why the old page showed no annotation for moves.
      if (r.op === "removed" || r.op === "changed" || r.op === "moved") out.push(r);
    }
    return out;
  }, [diff]);

  const list = (
    <CompareNav
      title={t("pdf.changes", { count: changes.length })}
      onPrev={() => step(-1)}
      onNext={() => step(1)}
      testId="pdf-nav"
      counts={
        <>
          <Badge tone="muted" className={OP_CLASS.added}>{t("pdf.op.added")} {diff.added}</Badge>
          <Badge tone="muted" className={OP_CLASS.removed}>{t("pdf.op.removed")} {diff.removed}</Badge>
          <Badge tone="muted" className={OP_CLASS.changed}>{t("pdf.op.changed")} {diff.changed}</Badge>
        </>
      }
    >
      {changes.map((r, i) => (
        <NavRow
          key={i}
          chip={t(OP_KEY[r.op])}
          tone={OP_CLASS[r.op]}
          where={t("pdf.page", { page: r.page })}
          active={i === activeIdx}
          onClick={() => focus(i)}
        >
          <PdfRowText row={r} />
        </NavRow>
      ))}
    </CompareNav>
  );

  const pager = (
    <div className="flex items-center gap-2 border-b border-line bg-panel px-3 py-1.5 text-[12px] text-slate-400">
      <button
        onClick={() => setPage((p) => Math.max(1, p - 1))}
        disabled={page <= 1}
        className="rounded border border-line px-1.5 py-0.5 disabled:opacity-40"
        aria-label="prev page"
      >
        <ChevronLeft className="h-3.5 w-3.5" />
      </button>
      <span>
        {page} / {diff.pages}
      </span>
      <button
        onClick={() => setPage((p) => Math.min(diff.pages, p + 1))}
        disabled={page >= diff.pages}
        className="rounded border border-line px-1.5 py-0.5 disabled:opacity-40"
        aria-label="next page"
      >
        <ChevronRight className="h-3.5 w-3.5" />
      </button>
      <span className="ml-auto hidden truncate text-[11px] text-slate-600 sm:inline">{t("pdf.hint")}</span>
    </div>
  );

  // The old pane gets the paired list in NEW-page order; the new pane its own. Each row carries
  // both sides, so a box drawn from `r.old` on the left sits level with the same clause's box
  // drawn from `r.new` on the right — sorting each pane by its own coordinates broke that.
  const renderPage = (side: "old" | "new", rows: PdfRow[] = boxesFor(side)) => {
    // Which page number each pane shows: the pager is one control, but a removal is numbered by
    // the OLD file and an addition by the NEW one. The row for the change being looked at says
    // which page of THIS side to draw; with nothing selected, both panes show `page`.
    const active = activeIdx >= 0 ? changes[activeIdx] : null;
    const shown = active
      ? ((side === "old" ? active.old?.page : active.new?.page) ?? active.page)
      : rows[0]?.page ?? page;
    return (
    <PdfPageCanvas
      key={`${side}-${shown}`}
      side={side}
      page={shown}
      bytes={side === "old" ? oldBytes : newBytes}
      rows={rows}
      active={active}
    />
    );
  };

  return (
    <CompareShell
      // Always both pages: a PDF comparison is two documents by definition. The one/two-column
      // switch is for the text families, where one column can still show the whole change (the new
      // file). A single PDF page would hide the old side's marks entirely.
      twoPane={true}
      oldSide={{ side: "old", caption: t("pdf.oldFile", { pages: diff.oldPages }), content: <div className="p-4">{renderPage("old", oldRowsInOrder)}</div> }}
      newSide={{ side: "new", caption: t("pdf.newFile", { pages: diff.newPages }), content: <div className="p-4" data-testid="pdf-diff">{renderPage("new")}</div> }}
      nav={list}
      testId="pdf-view"
      toolbar={pager}
      footer={
        diff.emptyPages.length ? (
          <div className="mx-auto mt-3 flex w-fit items-center gap-2 rounded-lg border border-amber-500/30 bg-amber-500/[0.08] px-3 py-1.5 text-[12px] text-amber-200">
            <ScanLine className="h-3.5 w-3.5" />
            {t("pdf.noTextLayer", { pages: diff.emptyPages.join(", ") })}
          </div>
        ) : null
      }
    />
  );
}

function PdfPageCanvas({
  side,
  page,
  bytes,
  rows,
  active,
}: {
  side: "old" | "new";
  page: number;
  bytes: ArrayBuffer;
  rows: PdfRow[];
  active: PdfRow | null;
}): React.ReactElement {
  const { t } = useI18n();
  const canvasRef = React.useRef<HTMLCanvasElement>(null);
  const [state, setState] = React.useState<"loading" | "ready" | "error">("loading");
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let cancelled = false;
    setState("loading");
    (async () => {
      try {
        const { pdfjsLib } = await loadPdfjs();
        const api = pdfjsLib as unknown as {
          getDocument: (o: { data: Uint8Array }) => { promise: Promise<unknown> };
        };
        // copy: pdf.js detaches the buffer it receives and the caller still owns it
        const doc = (await api.getDocument({ data: new Uint8Array(bytes.slice(0)) }).promise) as {
          numPages: number;
          getPage: (n: number) => Promise<{
            getViewport: (o: { scale: number }) => { width: number; height: number };
            render: (o: { canvasContext: CanvasRenderingContext2D; viewport: unknown }) => { promise: Promise<void> };
          }>;
        };
        // the old file may be shorter than the new one: an added page has no old side
        if (page > doc.numPages) {
          if (!cancelled) setState("ready");
          return;
        }
        const p = await doc.getPage(page);
        const viewport = p.getViewport({ scale: SCALE });
        const canvas = canvasRef.current;
        if (cancelled || !canvas) return;
        const dpr = Math.min(window.devicePixelRatio || 1, 2);
        canvas.width = Math.floor(viewport.width * dpr);
        canvas.height = Math.floor(viewport.height * dpr);
        canvas.style.width = `${viewport.width}px`;
        canvas.style.height = `${viewport.height}px`;
        const ctx = canvas.getContext("2d");
        if (!ctx) throw new Error("no 2d context");
        ctx.scale(dpr, dpr);
        await p.render({ canvasContext: ctx, viewport }).promise;
        if (cancelled) return;
        setState("ready");
      } catch (e) {
        if (cancelled) return;
        setError(e instanceof Error ? e.message : String(e));
        setState("error");
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [page, bytes]);

  return (
    <div className="relative" data-testid={`pdf-pane-${side}`}>
      {state === "loading" ? (
        <div className="flex h-[520px] items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
        </div>
      ) : null}
      {state === "error" ? (
        <div className="rounded-lg border border-red-500/30 bg-red-500/[0.08] p-3 text-[12.5px] text-red-200">
          {t("pdf.failed", { error })}
        </div>
      ) : null}
      <div className={cn("relative mx-auto w-fit shadow-xl", state !== "ready" && "hidden")}>
        <canvas ref={canvasRef} className="block bg-white" />
        {state === "ready"
          ? rows.flatMap((r, i) => {
              const line = (side === "old" ? r.old : r.new) ?? r.old ?? r.new;
              const rects = line?.rects ?? [];
              const isActive = active != null && active === r;
              // For changed rows on the OLD side, draw word-level del highlights instead of one
              // big amber box. The inline segments tell us which characters were removed; we map
              // them to character offsets within the line's text and then to rect positions.
              if (r.op === "changed" && r.inline && r.inline.some((seg) => seg.op !== "equal")) {
                // Word-level marks on BOTH pages. The kernel gives the paired sentences, so each
                // side can say which characters are its own: the old page strikes the removed words,
                // the new page tints the added ones. Drawing one amber box over the whole line (what
                // this did first) told the reader "somewhere in here" — the reported problem was
                // that the left page showed no word-level mark at all.
                const myLine = side === "old" ? r.old : r.new;
                const mySegs = r.inline.filter((seg) => (side === "old" ? seg.op !== "ins" : seg.op !== "del"));
                const want = side === "old" ? "del" : "ins";
                const fullText = myLine?.text ?? "";
                const myRects = myLine?.rects ?? [];
                const totalW = myRects.reduce((acc, rr) => acc + rr.w, 0);
                const overlays: React.ReactElement[] = [];
                if (totalW > 0 && fullText.length > 0) {
                  // Walk the line character by character, giving each the width share its position
                  // earns on this rect run. Uniform per-character width is an approximation, but it
                  // is monotone: a mark lands on the right part of the line even when the estimates
                  // are off by a character, which a per-rect average was not.
                  const perChar = totalW / fullText.length;
                  // rect offsets in the line, in points
                  let cursor = 0;
                  const spans = myRects.map((rect) => {
                    const from = cursor;
                    cursor += rect.w;
                    return { rect, from, to: cursor };
                  });
                  let offset = 0;
                  for (const seg of mySegs) {
                    const segStart = offset;
                    const segEnd = offset + seg.text.length;
                    offset = segEnd;
                    if (seg.op !== want) continue;
                    const xStart = segStart * perChar;
                    const xEnd = segEnd * perChar;
                    for (const { rect, from, to } of spans) {
                      const a = Math.max(xStart, from);
                      const b = Math.min(xEnd, to);
                      if (b <= a) continue;
                      overlays.push(
                        <span
                          key={`w-${i}-${segStart}-${from}`}
                          data-word-mark={want}
                          className={cn(
                            "pointer-events-none absolute rounded-[1px]",
                            want === "del"
                              ? "bg-red-500/45 ring-1 ring-red-500/85"
                              : "bg-emerald-500/45 ring-1 ring-emerald-500/85",
                            isActive && "ring-2 ring-brand",
                          )}
                          style={{
                            left: (rect.x + (a - from)) * SCALE,
                            top: rect.y * SCALE,
                            width: Math.max((b - a) * SCALE, 3),
                            height: Math.max(rect.h * SCALE, 8),
                          }}
                        />
                      );
                    }
                  }
                }
                // A faint outline keeps the whole edited line findable when only a few characters
                // are marked, and carries the "current row" ring during navigation.
                overlays.push(
                  ...myRects.map((rect, k) => (
                    <span
                      key={`${i}-${k}`}
                      className={cn("pointer-events-none absolute rounded-[2px] ring-1 ring-amber-500/30", isActive && "ring-2 ring-brand")}
                      style={{ left: rect.x * SCALE, top: rect.y * SCALE, width: Math.max(rect.w * SCALE, 6), height: Math.max(rect.h * SCALE, 8) }}
                    />
                  )),
                );
                return overlays;
              }
              if (r.op === "moved") {
                // A moved clause: identical text, different position. Draw a violet cover over the
                // whole line on BOTH pages — the same treatment Word gives relocated paragraphs.
                // Without this the old page showed nothing for a move, which is what the user
                // reported as "移没有遮盖层".
                const myLine = side === "old" ? r.old : r.new;
                const myRects = myLine?.rects ?? [];
                return myRects.map((rect, k) => (
                  <span
                    key={`mv-${i}-${k}`}
                    data-word-mark="move"
                    className={cn(
                      "pointer-events-none absolute rounded-[2px] bg-violet-500/20 ring-1 ring-violet-400/60",
                      isActive && "ring-2 ring-brand",
                    )}
                    style={{ left: rect.x * SCALE, top: rect.y * SCALE, width: Math.max(rect.w * SCALE, 6), height: Math.max(rect.h * SCALE, 8) }}
                  />
                ));
              }
              // Default: one box per rect with the operation colour
              return rects.map((rect, k) => (
                <span
                  key={`${i}-${k}`}
                  className={cn(
                    "pointer-events-none absolute rounded-[2px]",
                    r.op === "added" && "bg-emerald-400/30 ring-1 ring-emerald-500/70",
                    r.op === "removed" && "bg-red-400/30 ring-1 ring-red-500/70",
                    r.op === "changed" && "bg-amber-400/30 ring-1 ring-amber-500/70",
                    isActive && "ring-2 ring-brand",
                  )}
                  style={{
                    left: rect.x * SCALE,
                    top: rect.y * SCALE,
                    width: Math.max(rect.w * SCALE, 6),
                    height: Math.max(rect.h * SCALE, 8),
                  }}
                />
              ));
            })
          : null}
      </div>
    </div>
  );
}

const OP_BADGE: Record<string, { label: string; cls: string }> = {
  added: { label: "新增", cls: "bg-emerald-500/15 text-emerald-300" },
  removed: { label: "删除", cls: "bg-red-500/15 text-red-300" },
  changed: { label: "改动", cls: "bg-amber-500/15 text-amber-300" },
  moved: { label: "移动", cls: "bg-violet-500/20 text-violet-300" },
};

function PdfRowText({ row }: { row: PdfRow }): React.ReactElement {
  // A moved clause: identical words, different position. Print it once, in violet, with the move
  // badge — the earlier build dropped these rows entirely, so a reordered contract looked unchanged.
  if (row.op === "moved") {
    const text = row.new?.text ?? row.old?.text ?? "";
    return <span className="truncate text-violet-200/80">{text}</span>;
  }
  // A changed clause is printed as TWO rows — the old line with its removed words struck out, then
  // the new line with its added words tinted. One interleaved row reads as a sentence from neither
  // document ("各承按六四分担五成"), which is what made the PDF detail list feel wrong even once
  // the pairing itself was right.
  if (row.op === "changed" && row.inline) {
    // If every segment is "equal", the text is identical on both sides — this is a move, not an
    // edit. Show it once with a move indicator instead of two identical lines.
    const hasRealChange = row.inline.some((seg) => seg.op !== "equal");
    if (!hasRealChange) {
      const text = row.new?.text ?? row.old?.text ?? "";
      return (
        <span className="flex items-center gap-1 truncate">
          <span className="shrink-0 rounded bg-violet-500/20 px-1 text-[10px] text-violet-300">移动</span>
          <span className="truncate text-violet-200/80">{text}</span>
        </span>
      );
    }
    const side = (want: "old" | "new") =>
      row.inline!
        .filter((seg) => (want === "old" ? seg.op !== "ins" : seg.op !== "del"))
        .map((seg, i) => {
          const keep = want === "old" ? seg.op === "del" : seg.op === "ins";
          return (
            <span key={i} className={cn(
              keep
                ? (want === "old"
                    ? "bg-red-500/25 text-red-200 line-through decoration-red-400/60"
                    : "bg-emerald-500/25 text-emerald-200")
                : "text-slate-300",
            )}>
              {seg.text}
            </span>
          );
        });
    return (
      <span className="flex flex-col gap-0.5">
        <span className="truncate">{side("old")}</span>
        <span className="truncate">{side("new")}</span>
      </span>
    );
  }
  const text = row.new?.text ?? row.old?.text ?? "";
  return (
    <span className={cn("truncate", row.op === "added" ? "text-emerald-200" : "text-red-200/80 line-through")}>
      {text}
    </span>
  );
}