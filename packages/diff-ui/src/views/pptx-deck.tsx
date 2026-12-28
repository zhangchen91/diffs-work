import * as React from "react";
import { Presentation } from "lucide-react";
import { useI18n } from "@diffs/i18n";
import { cn } from "../lib/cn";
import { REGION_TONE_TEXT, MARK_TONE } from "../lib/revision-tone";
import { CompareShell, CompareNav, NavRow } from "./compare-shell";

/**
 * A deck diff, one slide at a time.
 *
 * The revision list gave a flat table of paragraphs, which is not what a deck looks like:
 * a reviewer reads slide by slide. Grouping by the slide part and rendering each slide as
 * a page keeps the review in the shape of the document being reviewed.
 *
 * The two-pane layout used to be a lie here: the switch only moved the side list, and the
 * deck itself stayed one card on the left. It now puts the old slide and the new slide of the
 * same slide number level, which is the only thing "side by side" can mean for slides.
 */
interface Rev {
  part?: string;
  kind: string;
  old?: string;
  new?: string;
  paired?: boolean;
  from?: string;
  to?: string;
  segments?: Array<{ op: string; text: string }>;
}

const OP_CLASS: Record<string, string> = {
  insert: REGION_TONE_TEXT.insert,
  delete: REGION_TONE_TEXT.delete,
  move: REGION_TONE_TEXT.move,
  change: "bg-amber-500/[0.16] text-amber-800",
};

const slideOf = (part?: string): number => {
  const m = /slide(\d+)\.xml$/.exec(part ?? "");
  return m ? Number(m[1]) : 0;
};

interface DeckSlide {
  slide: number;
  name: string;
  paragraphs: string[];
  oldParagraphs: string[];
}

export function PptxDeckView({
  revisions = [],
  slides = 0,
  containers = [],
  sideBySide = true,
}: {
  sideBySide?: boolean;
  revisions?: Rev[];
  slides?: number;
  containers?: Array<{ name: string; paragraphs: string[]; oldParagraphs: string[] }>;
}): React.ReactElement {
  const { t } = useI18n();

  // one entry per slide, in deck order, including the slides nothing changed on: a reader
  // looking at "slide 3 of 3" needs to see where it sits in the deck
  const deck = React.useMemo<DeckSlide[]>(() => {
    if (containers.length) {
      return containers
        .map((c) => ({ slide: slideOf(c.name), name: c.name, paragraphs: c.paragraphs ?? [], oldParagraphs: c.oldParagraphs ?? [] }))
        .sort((a, b) => a.slide - b.slide);
    }
    const byName = new Map<string, Rev[]>();
    for (const r of revisions) {
      const n = slideOf(r.part);
      const key = `ppt/slides/slide${n}.xml`;
      byName.set(key, [...(byName.get(key) ?? []), r]);
    }
    return [...byName.entries()]
      .sort((a, b) => slideOf(a[0]) - slideOf(b[0]))
      .map(([name, list]) => ({
        slide: slideOf(name),
        name,
        paragraphs: list.map((r) => r.new ?? r.old ?? ""),
        oldParagraphs: list.map((r) => r.old ?? r.new ?? ""),
      }));
  }, [containers, revisions]);

  // text → how it changed. A delete and an insert the kernel paired are one edit, so the new
  // text is tinted as an edit (amber) rather than as an unrelated addition (green).
  const marks = React.useMemo(() => {
    const m = new Map<number, Map<string, "edit" | "add" | "del">>();
    for (const r of revisions) {
      const n = slideOf(r.part);
      const map = m.get(n) ?? new Map<string, "edit" | "add" | "del">();
      const kind = r.paired ? "edit" : r.kind === "insert" ? "add" : r.kind === "delete" ? "del" : "edit";
      if (r.new) map.set(r.new, kind);
      if (r.old && !r.new) map.set(r.old, "del");
      m.set(n, map);
    }
    return m;
  }, [revisions]);

  const segsByText = React.useMemo(() => {
    const m = new Map<string, Array<{ op: string; text: string }>>();
    for (const r of revisions) if (r.segments?.length && r.new) m.set(r.new, r.segments);
    return m;
  }, [revisions]);

  // slides whose position changed, keyed by their new number
  const movedTo = React.useMemo(() => {
    const m = new Map<number, string>();
    for (const r of revisions) {
      if (r.kind !== "move") continue;
      const to = Number(r.to ?? 0);
      if (to > 0) m.set(to, r.from ?? "");
    }
    return m;
  }, [revisions]);

  const [active, setActive] = React.useState(0);
  const current = deck[active] ?? deck[0];

  const step = (d: number) => {
    if (!deck.length) return;
    setActive((i) => (i + d + deck.length) % deck.length);
  };

  const slideCard = (s: DeckSlide, side: "old" | "new"): React.ReactElement => {
    const slideMarks = marks.get(s.slide) ?? new Map<string, "edit" | "add" | "del">();
    const untouched = slideMarks.size === 0;
    const list = side === "old" ? s.oldParagraphs : s.paragraphs;
    return (
      <div className="mx-auto w-full max-w-[680px] rounded-lg bg-white p-5 shadow-xl" data-testid={`pptx-slide-${side}`}>
        <div className="mb-3 flex items-center gap-2 border-b border-slate-200 pb-2">
          <Presentation className="h-3.5 w-3.5 text-slate-400" />
          <span className="text-[11px] text-slate-500">
            {t("pptx.slide", { count: s.slide || 0 })}
            {slides > 0 ? ` / ${slides}` : ""}
          </span>
          {side === "new" && movedTo.has(s.slide) ? (
            <span className="rounded bg-violet-500/[0.18] px-1.5 text-[11px] text-violet-700">
              {t("pptx.movedFrom", { from: movedTo.get(s.slide) })}
            </span>
          ) : null}
          {side === "new" && untouched && !movedTo.has(s.slide) ? (
            <span className="ml-auto text-[11px] text-slate-400">{t("pptx.same")}</span>
          ) : null}
        </div>
        <div className="space-y-1 text-[13.5px] leading-relaxed" style={{ color: "#1f2328" }}>
          {list.map((p, i) => {
            const hit = slideMarks.get(p);
            const isTitle = i === 0;
            const segs = segsByText.get(p);
            return (
              <div
                key={i}
                className={cn(
                  "rounded px-1.5 py-0.5",
                  isTitle && "mb-1 font-semibold",
                  side === "new" && hit === "edit" && "bg-amber-500/[0.20]",
                  side === "new" && hit === "add" && REGION_TONE_TEXT.insert,
                  hit === "del" && (side === "old" ? REGION_TONE_TEXT.delete : ""),
                  side === "old" && hit && "bg-red-500/[0.08]",
                )}
              >
                {side === "new" && segs
                  ? segs.map((x, k) =>
                      x.op === "ins" ? (
                        <span key={k} className={MARK_TONE.ins}>{x.text}</span>
                      ) : x.op === "same" ? (
                        <span key={k}>{x.text}</span>
                      ) : null,
                    )
                  : p}
              </div>
            );
          })}
        </div>
      </div>
    );
  };

  const list = (
    <CompareNav
      title={t("word.changes", { count: revisions.length })}
      onPrev={() => step(-1)}
      onNext={() => step(1)}
      testId="pptx-nav"
    >
      {deck.map((c, gi) => (
        <NavRow
          key={c.slide}
          chip={t("pptx.slideShort", { count: c.slide || 0 })}
          active={gi === active}
          onClick={() => setActive(gi)}
        >
          {c.paragraphs[0] ?? ""}
          {" · "}
          {movedTo.has(c.slide)
            ? t("pptx.movedFrom", { from: movedTo.get(c.slide) })
            : t("word.changes", { count: marks.get(c.slide)?.size ?? 0 })}
        </NavRow>
      ))}
    </CompareNav>
  );

  if (!current) {
    return (
      <div className="flex h-full items-center justify-center text-[13px] text-slate-500" data-testid="pptx-deck-empty">
        {t("compare.same")}
      </div>
    );
  }

  return (
    <CompareShell
      twoPane={sideBySide}
      oldSide={{ side: "old", caption: t("pptx.oldDeck"), content: <div className="p-5">{slideCard(current, "old")}</div> }}
      newSide={{ side: "new", caption: t("pptx.newDeck"), content: <div className="p-5" data-testid="pptx-deck">{slideCard(current, "new")}</div> }}
      nav={list}
      testId="pptx-view"
    />
  );
}