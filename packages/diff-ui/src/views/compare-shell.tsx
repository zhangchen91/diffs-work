import * as React from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useI18n } from "@diffs/i18n";
import { cn } from "../lib/cn";

/**
 * The frame every page-shaped family (Word, slides, PDF) renders inside.
 *
 * These three views each grew their own layout, and the three disagreed:
 *
 * - Word, with two panes on, printed both versions on the left and pushed the change list into
 *   the *right* column — so "side by side" meant "document | a list", not "old | new".
 * - Slides had a single card whichever way the switch pointed; nothing ever put the old deck
 *   next to the new one, and the list was the only thing the switch appeared to control.
 * - PDF had no text pane at all, so the switch changed where the list sat and nothing else.
 *
 * Here the two meanings are separated, which is what the switch is supposed to say:
 *
 * - **two panes** → the old file on the left, the new file on the right. Same frame, same
 *   gutter, same headers, in all three families.
 * - **one pane** → the new file rendered on its own, changes marked in place.
 *
 * The change list is never a column of the body: it lives in `<CompareShell.Nav>`, a strip that
 * floats over the panes on a wide screen and becomes a collapsed sheet on a narrow one, so the
 * document always gets the full width of the card.
 */

/** One side of the comparison: what to call it and what to render. */
export interface PaneSide {
  /** "old" / "new" — decides the label and the tone of the heading. */
  side: "old" | "new";
  /** A short caption under the heading (file name, page count…). */
  caption?: string;
  content: React.ReactNode;
}

export function CompareShell({
  twoPane,
  oldSide,
  newSide,
  nav,
  alignedBody,
  toolbar,
  footer,
  testId,
}: {
  /** true → old | new; false → the new side only */
  twoPane: boolean;
  oldSide: PaneSide;
  newSide: PaneSide;
  /** the change list / navigation strip (rendered beside, never as a body column) */
  nav?: React.ReactNode;
  /**
   * A body that already lays out BOTH columns itself, row by row (the Word split: a paragraph
   * and the paragraph it became sit level). The shell still draws the two headers, the gutter and
   * the responsive stacking, but the content is this one element — not two independent columns,
   * which is what made Word drift out of step.
   */
  alignedBody?: React.ReactNode;
  /** a control strip above the panes (page pager…) */
  toolbar?: React.ReactNode;
  /** a note below the panes (pages with no text layer…) */
  footer?: React.ReactNode;
  testId?: string;
}): React.ReactElement {
  const { t } = useI18n();
  const header = (s: PaneSide) => (
    <header className="sticky top-0 z-10 flex items-center gap-2 border-b border-slate-200 bg-white/95 px-3 py-1.5 text-[11px] backdrop-blur">
      <span
        className={cn(
          "rounded px-1.5 py-0.5 font-medium",
          s.side === "old" ? "bg-slate-100 text-slate-600" : "bg-emerald-50 text-emerald-700",
        )}
      >
        {s.side === "old" ? t("compare.old") : t("compare.new")}
      </span>
      {s.caption ? <span className="truncate text-slate-400">{s.caption}</span> : null}
    </header>
  );
  if (alignedBody) {
    return (
      <div className="flex h-full min-h-0 flex-col" data-testid={testId} data-panes={2} data-aligned="true">
        {toolbar ? <div className="shrink-0">{toolbar}</div> : null}
        <div className="flex min-h-0 flex-1">
          <div className="scroll-thin min-h-0 min-w-0 flex-1 overflow-auto bg-white" data-testid="aligned-panes">
            {/* only the header row is a grid of two: the body below already lays out both
                columns row by row, and wrapping it in a second two-column grid split it into
                one nested cell each — the old side squeezed to a third of the width and the new
                side pushed underneath. */}
            <div className="grid grid-cols-2 gap-px bg-slate-200">
              {header(oldSide)}
              {header(newSide)}
            </div>
            {alignedBody}
          </div>
          {nav}
        </div>
        {footer ? <div className="shrink-0">{footer}</div> : null}
      </div>
    );
  }
  const sides = twoPane ? [oldSide, newSide] : [newSide];
  return (
    <div className="flex h-full min-h-0 flex-col" data-testid={testId} data-panes={twoPane ? 2 : 1}>
      {toolbar ? <div className="shrink-0">{toolbar}</div> : null}
      {/* Desktop: body + nav side by side. Mobile: body on top, nav as a bottom sheet below. */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <div
          className={cn(
            "scroll-thin grid min-h-0 min-w-0 flex-1 overflow-auto",
            // Two panes stack below `md`: two 180px columns of contract text are unreadable, and
            // a phone reviewer still needs to reach both versions.
            twoPane ? "grid-cols-1 gap-px bg-line md:grid-cols-2" : "grid-cols-1",
          )}
        >
          {sides.map((s) => (
            <section
              key={s.side}
              data-testid={`pane-${s.side}`}
              className={cn("flex min-h-0 min-w-0 flex-col bg-white", !twoPane && "min-h-full")}
            >
              {twoPane ? header(s) : null}
              <div className="min-h-0 flex-1">{s.content}</div>
            </section>
          ))}
        </div>
        {/* On mobile the nav drops below the body; on desktop it stays as a right column. */}
        <div className="order-last md:order-none">{nav}</div>
      </div>
      {footer ? <div className="shrink-0">{footer}</div> : null}
    </div>
  );
}

/**
 * The change list.
 *
 * Wide: a narrow column pinned to the card's right edge. Narrow: a single collapsed row that
 * opens as a sheet over the body, so it can never squeeze the document to a ribbon — which is
 * what an unconditional `md:flex-row` aside did to the one-column Word view.
 */
export function CompareNav({
  title,
  counts,
  children,
  onPrev,
  onNext,
  testId,
}: {
  title: string;
  counts?: React.ReactNode;
  children: React.ReactNode;
  onPrev?: () => void;
  onNext?: () => void;
  testId?: string;
}): React.ReactElement {
  const [open, setOpen] = React.useState(false);
  return (
    <aside
      data-testid={testId ?? "compare-nav"}
      data-open={open ? "true" : "false"}
      className={cn(
        "flex shrink-0 flex-col border-line bg-panel",
        // wide: a fixed column; narrow: a bottom sheet that only takes space when opened
        "border-t md:w-64 md:border-l md:border-t-0",
        open ? "max-h-[60%]" : "max-h-[32px] md:max-h-none",
        "md:h-full",
      )}
    >
      <div className="flex items-center gap-1.5 px-2.5 py-1.5 text-[12px] md:flex-wrap">
        <button
          className="flex min-w-0 flex-1 items-center gap-1.5 text-left text-slate-300 md:pointer-events-none"
          onClick={() => setOpen((v) => !v)}
          aria-expanded={open}
          data-testid="compare-nav-toggle"
        >
          <span className="truncate">{title}</span>
        </button>
        <span className="ml-auto flex items-center gap-1">
          <button
            onClick={onPrev}
            disabled={!onPrev}
            className="rounded border border-line px-1.5 py-0.5 text-slate-400 hover:text-white disabled:opacity-40"
            aria-label="prev"
          >
            <ChevronLeft className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={onNext}
            disabled={!onNext}
            className="rounded border border-line px-1.5 py-0.5 text-slate-400 hover:text-white disabled:opacity-40"
            aria-label="next"
          >
            <ChevronRight className="h-3.5 w-3.5" />
          </button>
        </span>
      </div>
      {counts ? <div className="hidden flex-wrap gap-1.5 border-t border-line px-2.5 py-1.5 md:flex">{counts}</div> : null}
      <div
        className={cn(
          "scroll-thin min-h-0 flex-1 overflow-auto border-t border-line",
          open ? "block" : "hidden md:block",
        )}
      >
        {children}
      </div>
    </aside>
  );
}

/** One entry in the change list: an operation chip, a position, and the text. */
export function NavRow({
  tone,
  chip,
  where,
  active,
  onClick,
  children,
}: {
  tone?: string;
  chip: string;
  where?: string;
  active?: boolean;
  onClick?: () => void;
  children?: React.ReactNode;
}): React.ReactElement {
  return (
    <button
      onClick={onClick}
      data-active={active ? "true" : "false"}
      className={cn(
        "flex w-full flex-col gap-0.5 border-b border-line/50 px-2.5 py-1.5 text-left text-[12px]",
        active ? "bg-white/[0.07]" : "hover:bg-white/[0.03]",
      )}
    >
      <span className="flex items-center gap-1.5">
        <span className={cn("rounded px-1 text-[10.5px]", tone)}>{chip}</span>
        {where ? <span className="text-slate-600">{where}</span> : null}
      </span>
      {children ? <span className="truncate text-slate-400">{children}</span> : null}
    </button>
  );
}