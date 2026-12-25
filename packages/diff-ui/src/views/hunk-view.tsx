import * as React from "react";
import { cn } from "../lib/cn";
import { CodeLine } from "./code-line";
import { highlightSided } from "../lib/highlight";
import type { TextDiffResult } from "@diffs/core-text";
import { useOptionalI18n } from "@diffs/i18n";
import { DiffRuler, rulerMarksFrom } from "./diff-ruler";
import { colourFor, initials } from "../lib/blame-colour";
import { splitRows, splitTag, type SplitPair } from "../lib/split-pairs";
import "./review-diff.css";

/**
 * The five labels this view needs, with or without an i18n provider.
 *
 * `hunk-view` is mounted both by the site (inside `<I18nProvider>`) and by surfaces that have no
 * provider at all — the DSH card among them. Requiring the provider made those surfaces throw and
 * lose the whole row, so the labels are read optionally and fall back to the same Chinese copy the
 * default locale carries.
 * @returns a `t` function with the view's own keys resolved.
 */
function useViewLabels(): (key: string, vars?: { count?: number }) => string {
  const runtime = useOptionalI18n();
  return React.useCallback((key: string, vars?: { count?: number }) => {
    if (runtime !== null) return runtime.t(key, vars as never);
    if (key === "compare.same") return "两份内容完全一致";
    if (key === "compare.same.desc") return "结构化比对后没有差异。";
    if (key === "compare.pickTwo") return "选择两个文件后，这里会显示差异。";
    if (key === "compare.truncated") return `结果较长，已截断显示前 ${vars?.count ?? 0} 行`;
    return key;
  }, [runtime]);
}

/** Rich row produced by the markdown/AST engines (inline marks + move tags). */
export interface RichLine {
  kind: "equal" | "insert" | "delete" | "move" | "style";
  oldLine: number | null;
  newLine: number | null;
  text: string;
  inline?: Array<{ op: "equal" | "insert" | "delete"; text: string; mark?: string }>;
}

export interface RichHunk {
  header: string;
  lines: RichLine[];
}

/** Opt-in review controls. Passing none leaves the view exactly as it is today. */
export interface RichHunkReview {
  /** Keys of the rows that go into the commit, by `old:new`. */
  selection?: ReadonlySet<string>;
  /** Toggle one row. */
  onToggleRow?: (key: string) => void;
  /** Toggle a whole hunk; the keys are its changed rows. */
  onToggleHunk?: (keys: string[]) => void;
  /** Which hunks are folded shut, by index. */
  folded?: ReadonlySet<number>;
  /** Toggle a hunk open or shut. */
  onToggleFold?: (index: number) => void;
  /** Side by side, with the old and new versions in two columns. */
  split?: boolean;
  /** Wrap long lines. Defaults to the website's behaviour, which wraps. */
  wrap?: boolean;
  /** Blame entries, one per line of the new side; absent turns the gutter off. */
  blame?: Array<{ line: number; sha: string; author: string; date: string; summary: string }> | null;
  /** Commit an edit to one new-side line. */
  onEditLine?: (line: number, text: string) => void;
  /** Lines being edited, keyed by new-side line number. */
  edits?: ReadonlyMap<number, string>;
}

/** The key a tick uses, the same one `ReviewDiff` uses. */
function richKey(l: RichLine): string {
  return `${l.oldLine ?? ""}:${l.newLine ?? ""}`;
}

/**
 * Pair the lines of a hunk for the two-column layout.
 *
 * A run of removals followed by a run of additions is the same change seen from
 * two sides, so the runs are zipped: the first removal sits opposite the first
 * addition. Pairing them by index keeps the columns aligned even when the counts
 * differ, and the shorter side simply runs out.
 */
/**
 * A line being edited in place.
 *
 * Enter commits, Escape abandons, blur commits — a change typed into a line
 * should not be lost by clicking elsewhere, which is the failure mode of an
 * editor that only listens for Enter.
 */
function EditCell({ value, onDone }: { value: string; onDone: (text: string) => void }): React.ReactElement {
  const [text, setText] = React.useState(value);
  const done = React.useRef(false);
  const commit = (v: string) => {
    if (done.current) return;
    done.current = true;
    onDone(v);
  };
  return (
    <input
      autoFocus
      className="w-full rounded-[2px] border border-sky-500/50 bg-sky-500/10 px-[2px] font-mono text-[12.5px] outline-none"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit(text);
        } else if (e.key === "Escape") {
          e.preventDefault();
          commit(value);
        }
      }}
      onBlur={() => commit(text)}
    />
  );
}

/**
 * The changed rows of one hunk, as tick keys.
 *
 * The block is the unit a reviewer thinks in, so the header carries a control
 * for the whole of it; the per-row ticks remain for the case where one line of a
 * block should not go in.
 */
function richHunkKeys(h: RichHunk): string[] {
  return h.lines.filter((l) => l.kind !== "equal").map(richKey);
}


/**
 * The split row's background, in the website's colours.
 *
 * The site tints by what happened — `#07c480` for an addition, `#ff2e3f` for a
 * removal, `#009fff` when a line was edited in place and `#a78bfa` for a move —
 * rather than "left is red, right is green". A row that pairs a removal with an
 * addition is an edit, and reads blue on both sides.
 */
function splitTone(kind: string | undefined, other: string | undefined): string {
  if (!kind || kind === "equal") return "";
  if (kind === "move") return "bg-[#a78bfa]/10";
  if (kind === "style") return "bg-[#009fff]/10";
  if (other && other !== kind && other !== "equal") return "bg-[#009fff]/10";
  return kind === "delete" ? "bg-[#ff2e3f]/10" : "bg-[#07c480]/10";
}

export function RichHunkView({
  hunks,
  doc,
  file = "",
  review,
}: {
  hunks: RichHunk[];
  doc?: "md" | "code";
  file?: string;
  /** Optional ticks. Absent means a read-only view — the website's case. */
  review?: RichHunkReview;
}): React.ReactElement {
  const t = useViewLabels();
  // Ruler + keyboard navigation, the same two affordances the block view has: `n` / `p` step
  // through the changes, so a long comparison can be read without scrolling by hand.
  const scrollRef = React.useRef<HTMLDivElement | null>(null);
  const [viewport, setViewport] = React.useState<[number, number] | null>(null);
  const rows = React.useMemo(
    () => hunks.flatMap((h) => h.lines.map((l) => l.kind)),
    [hunks],
  );
  const jump = (fraction: number) => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: (el.scrollHeight - el.clientHeight) * fraction, behavior: "smooth" });
  };
  // Mark the rows that carry a change so `n` / `p` can stop on them.
  const changeTops = React.useMemo(() => {
    const el = scrollRef.current;
    if (!el) return [] as number[];
    return Array.from(el.querySelectorAll<HTMLElement>("tr[data-change]")).map((tr) => tr.offsetTop);
  }, [hunks]);
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "n" && e.key !== "p") return;
      const el = scrollRef.current;
      if (!el) return;
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA")) return;
      // Measure in the container's own coordinate space: `offsetTop` is relative to the nearest
      // positioned ancestor, which is the table, so every row reports the same small number.
      const top = el.getBoundingClientRect().top;
      const stops = Array.from(el.querySelectorAll<HTMLElement>("tr[data-change]"))
        .map((tr) => tr.getBoundingClientRect().top - top + el.scrollTop)
        .sort((a, b) => a - b);
      if (!stops.length) return;
      const here = el.scrollTop;
      // The row we jumped to sits at `here + 24` after scrolling; compare against that, not
      // against the raw scroll position, or the same stop is chosen forever.
      const anchor = here + 24;
      const next =
        e.key === "n"
          ? stops.find((y) => y > anchor + 8) ?? stops[stops.length - 1]
          : [...stops].reverse().find((y) => y < anchor - 8) ?? stops[0];
      el.scrollTo({ top: Math.max(0, next - 24), behavior: "auto" });
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [hunks]);
  const onScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const span = el.scrollHeight - el.clientHeight;
    const start = span > 0 ? el.scrollTop / span : 0;
    const visible = el.scrollHeight > 0 ? el.clientHeight / el.scrollHeight : 1;
    setViewport([start, Math.min(1, start + visible)]);
  };
  if (!hunks.length)
    return (
      <div
        className="flex h-full flex-col items-center justify-center gap-2 text-center text-slate-400"
        data-testid="diffs"
      >
        <div className="text-[15px] text-slate-300">{t("compare.same")}</div>
        <div className="text-[12px] text-slate-600">{t("compare.same.desc")}</div>
      </div>
    );
  return (
    <div className="flex min-h-0 max-h-[70vh]">
    <div
      ref={scrollRef}
      onScroll={onScroll}
      className="scroll-thin min-h-0 flex-1 overflow-auto font-mono text-[12.5px] leading-[1.6]"
      data-testid="diffs"
    >
      {hunks.map((h, i) => {
        // colour the hunk as one run, with each row tagged by the file it came from, so a
        // docstring or comment spanning lines keeps its colour and a deleted opener does not
        // tint the context below it
        const lineTokens = highlightSided(
          h.lines.map((l) => ({
            text: l.text,
            side: l.kind === "delete" ? ("old" as const) : l.kind === "insert" ? ("new" as const) : ("both" as const),
          })),
          file,
        );
        return (
        <div key={i} className="border-b border-line/60">
          <div
            className={
              "sticky left-0 bg-panel-2/80 px-3 py-1 text-[11.5px] text-sky-300/80" +
              (review?.onToggleFold ? " cursor-pointer select-none" : "")
            }
            onClick={review?.onToggleFold ? () => review.onToggleFold!(i) : undefined}
            title={review?.onToggleFold ? (review.folded?.has(i) ? "展开这段改动" : "折叠这段改动") : undefined}
          >
            {review?.onToggleFold ? (review.folded?.has(i) ? "▸ " : "▾ ") : null}
            {review?.onToggleHunk ? (() => {
              const keys = richHunkKeys(h);
              if (keys.length === 0) return null;
              const total = keys.length;
              const picked = keys.filter((k) => review.selection?.has(k)).length;
              // Three states, as the reference client draws them: none, all, and
              // a dash for a block that is only partly picked.
              const state = picked === 0 ? "off" : picked === total ? "on" : "part";
              return (
                <button
                  type="button"
                  className={"rd-box mr-1.5 " + state}
                  onClick={(e) => {
                    e.stopPropagation();
                    review.onToggleHunk!(keys);
                  }}
                  title={state === "on" ? "整块排除（不进这次提交）" : "整块纳入这次提交"}
                  aria-pressed={state === "on"}
                >
                  {state === "on" ? "✓" : state === "part" ? "–" : ""}
                </button>
              );
            })() : null}
            {h.header}
          </div>
          {review?.folded?.has(i) ? null : review?.split ? (
          <table className="w-full table-fixed border-collapse">
            <colgroup>
              {review?.blame ? <col style={{ width: 52 }} /> : null}
              <col style={{ width: 44 }} />
              <col style={{ width: `calc(50% - ${review ? 57 : 48}px)` }} />
              <col style={{ width: review?.onToggleHunk ? 44 : 8 }} />
              <col style={{ width: 44 }} />
              <col style={{ width: `calc(50% - ${review ? 57 : 48}px)` }} />
            </colgroup>
            <tbody>
              {splitRows(h.lines).map((pair, k) => (
                <tr key={k} data-change={pair.change ? "" : undefined}>
                  {review?.blame ? (
                    <td className="select-none px-1 align-middle">
                      {(() => {
                        const n = pair.right?.newLine ?? pair.left?.newLine;
                        const hit = n != null ? review.blame![n - 1] : undefined;
                        if (!hit) return null;
                        const prev = n! > 1 ? review.blame![n! - 2] : undefined;
                        return (
                          <span className="flex items-center gap-1" title={`${hit.author} · ${hit.date} · ${hit.sha}\n${hit.summary}`}>
                            <span className="h-3.5 w-[2px] rounded" style={{ background: colourFor(hit.author) }} />
                            {prev?.sha === hit.sha ? null : (
                              <span className="text-[9.5px] tracking-wide" style={{ color: colourFor(hit.author) }}>
                                {initials(hit.author)}
                              </span>
                            )}
                          </span>
                        );
                      })()}
                    </td>
                  ) : null}
                  <td className="select-none border-r border-line/50 px-2 text-right text-[11px] text-slate-600">
                    {pair.left?.oldLine ?? ""}
                  </td>
                  <td className={(review?.wrap === false ? "whitespace-pre " : "whitespace-pre-wrap break-words ") + "px-3 py-[1px] " + splitTone(pair.left?.kind, pair.right?.kind)}>
                    {pair.left ? <CodeLine text={pair.left.text} file={file} /> : null}
                    {splitTag(pair.left?.kind, !!pair.moved) ? (
                      <span className="rd-tag">{splitTag(pair.left?.kind, !!pair.moved)}</span>
                    ) : null}
                  </td>
                  {review?.onToggleHunk ? (
                    <td className="bg-panel-2 text-center align-middle">
                      {pair.change && pair.left ? (() => {
                        const key = richKey(pair.left);
                        const on = !!review.selection?.has(key);
                        return (
                          <button
                            type="button"
                            className={"rd-box" + (on ? " on" : "")}
                            onClick={() => review.onToggleRow?.(key)}
                            title={on ? "这一行不进提交" : "这一行进提交"}
                            aria-pressed={on}
                          >
                            {on ? "✓" : ""}
                          </button>
                        );
                      })() : null}
                    </td>
                  ) : (
                    <td className="bg-panel-2" />
                  )}
                  <td className="select-none border-r border-line/50 px-2 text-right text-[11px] text-slate-600">
                    {pair.right?.newLine ?? ""}
                  </td>
                  <td className={(review?.wrap === false ? "whitespace-pre " : "whitespace-pre-wrap break-words ") + "px-3 py-[1px] " + splitTone(pair.right?.kind, pair.left?.kind)}>
                    {pair.right ? <CodeLine text={pair.right.text} file={file} /> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          ) : (
          <table className="w-full table-fixed border-collapse">
            <colgroup>
              {review?.blame ? <col style={{ width: 52 }} /> : null}
              <col style={{ width: 44 }} />
              <col style={{ width: 44 }} />
              <col />
            </colgroup>
            <tbody>
              {h.lines.map((l, k) => (
                <tr
                  key={k}
                  data-change={l.kind === "equal" ? undefined : ""}
                  className={
                    l.kind === "insert"
                      ? "bg-emerald-500/[0.09]"
                      : l.kind === "delete"
                        ? "bg-red-500/[0.09]"
                        : l.kind === "move"
                          ? "bg-violet-500/[0.08]"
                          : undefined
                  }
                >
                  {review ? (
                    <td className="select-none px-0 align-middle">
                      {l.kind === "equal" ? null : (
                        <button
                          type="button"
                          className={
                            "block h-4 w-4 rounded-[2px] border text-[9px] leading-none " +
                            (review.selection?.has(richKey(l))
                              ? "border-emerald-500 bg-emerald-500 text-emerald-950"
                              : "border-slate-600 bg-transparent text-slate-500")
                          }
                          onMouseEnter={(e) => {
                            // Hover shows the row control; it is invisible otherwise.
                            e.currentTarget.style.opacity = "1";
                          }}
                          style={{ opacity: review.selection?.has(richKey(l)) ? 1 : 0.25 }}
                          onClick={() => review.onToggleRow?.(richKey(l))}
                          title={review.selection?.has(richKey(l)) ? "这一行不进提交" : "这一行进提交"}
                        >
                          {review.selection?.has(richKey(l)) ? "✓" : ""}
                        </button>
                      )}
                    </td>
                  ) : null}
                  {review?.blame ? (
                    <td className="select-none px-1 align-middle">
                      {(() => {
                        const hit = l.newLine != null ? review.blame![l.newLine - 1] : undefined;
                        if (!hit) return null;
                        const prev = l.newLine! > 1 ? review.blame![l.newLine! - 2] : undefined;
                        return (
                          <span
                            className="flex items-center gap-1"
                            title={`${hit.author} · ${hit.date} · ${hit.sha}\n${hit.summary}`}
                          >
                            <span className="h-3.5 w-[2px] rounded" style={{ background: colourFor(hit.author) }} />
                            {prev?.sha === hit.sha ? null : (
                              <span className="text-[9.5px] tracking-wide" style={{ color: colourFor(hit.author) }}>
                                {initials(hit.author)}
                              </span>
                            )}
                          </span>
                        );
                      })()}
                    </td>
                  ) : null}
                  <td className="select-none border-r border-line/50 px-2 text-right text-[11px] text-slate-600">{l.oldLine ?? ""}</td>
                  <td className="select-none border-r border-line/50 px-2 text-right text-[11px] text-slate-600">{l.newLine ?? ""}</td>
                  <td
                    className={(review?.wrap === false ? "whitespace-pre " : "whitespace-pre-wrap break-words ") + "px-3 py-[1px]"}
                    onDoubleClick={
                      review?.onEditLine && l.newLine != null && l.kind !== "delete"
                        ? () => review.onEditLine!(l.newLine!, l.text)
                        : undefined
                    }
                  >
                    {review?.edits?.get(l.newLine ?? -1) !== undefined ? (
                      <EditCell
                        value={review.edits.get(l.newLine!)!}
                        onDone={(text) => review.onEditLine!(l.newLine!, text)}
                      />
                    ) : null}
                    <span
                      className="mr-1.5 select-none text-slate-600"
                      style={review?.edits?.get(l.newLine ?? -1) !== undefined ? { display: "none" } : undefined}
                    >
                      {l.kind === "insert" ? "+" : l.kind === "delete" ? "-" : l.kind === "move" ? "~" : " "}
                    </span>
                    {l.inline ? (
                      l.inline.map((seg, j) => (
                        <span
                          key={j}
                          className={
                            seg.op === "insert"
                              ? "rounded-[2px] bg-emerald-500/25 text-emerald-100"
                              : seg.op === "delete"
                                ? "rounded-[2px] bg-red-500/25 text-red-100 line-through"
                                : seg.mark === "strong"
                                  ? "font-semibold text-slate-200"
                                  : undefined
                          }
                        >
                          {seg.text}
                        </span>
                      ))
                    ) : (
                      <CodeLine
                        text={l.text}
                        file={file}
                        tokens={lineTokens[k]}
                        tone={l.kind === "delete" ? "text-red-200/80" : l.kind === "insert" ? "text-emerald-200/90" : undefined}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          )}
        </div>
        );
      })}
    </div>
    <DiffRuler
      marks={rulerMarksFrom(
        hunks.map((h) => ({ operation: "update", lines: h.lines.map((l) => ({ kind: l.kind })) })),
        rows.length,
      )}
      viewport={viewport}
      onJump={jump}
    />
    </div>
  );
}


export interface InlineSeg {
  op: "equal" | "insert" | "delete";
  text: string;
}

/** Side-by-side / unified rendering of hunks. Pure presentation, no engine calls. */
export function HunkView({
  result,
  mode = "unified",
  maxLines = 400,
}: {
  result: TextDiffResult | null;
  mode?: "unified" | "split";
  maxLines?: number;
}): React.ReactElement {
  const t = useViewLabels();
  if (!result) {
    return (
      <div className="flex h-full items-center justify-center px-6 text-center text-[13px] text-slate-500">
        {t("compare.pickTwo")}
      </div>
    );
  }
  if (!result.hunks.length) {
    return (
      <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
        <div className="text-[15px] font-medium text-slate-300">{t("compare.same")} ✨</div>
      </div>
    );
  }

  let budget = maxLines;
  return (
    <div className="scroll-thin h-full overflow-auto font-mono text-[12.5px] leading-[1.55]">
      {result.hunks.map((h, hi) => {
        const rows = budget > 0 ? h.lines : [];
        budget -= h.lines.length;
        return (
          <div key={hi} className="border-b border-line/60">
            <div className="sticky left-0 bg-panel-2/80 px-3 py-1 text-[11.5px] text-sky-300/80 select-none">
              {h.header}
            </div>
            <table className="w-full table-fixed border-collapse">
              <colgroup>
                <col style={{ width: 48 }} />
                <col style={{ width: 48 }} />
                <col />
              </colgroup>
              <tbody>
                {rows.map((l, li) => {
                  const inline =
                    l.kind === "equal" ? null : result.inline[`${l.oldLine}:${l.newLine}`];
                  return (
                    <tr
                      key={li}
                      className={cn(
                        l.kind === "insert" && "bg-emerald-500/[0.09]",
                        l.kind === "delete" && "bg-red-500/[0.09]",
                      )}
                    >
                      <td className="select-none border-r border-line/50 px-2 text-right text-[11px] text-slate-600">
                        {l.oldLine ?? ""}
                      </td>
                      <td className="select-none border-r border-line/50 px-2 text-right text-[11px] text-slate-600">
                        {l.newLine ?? ""}
                      </td>
                      <td className="whitespace-pre-wrap break-words px-3 py-[1px]">
                        <span
                          className={cn(
                            "mr-1.5 select-none",
                            l.kind === "insert" && "text-emerald-400",
                            l.kind === "delete" && "text-red-400",
                            l.kind === "equal" && "text-slate-700",
                          )}
                        >
                          {l.kind === "insert" ? "+" : l.kind === "delete" ? "−" : " "}
                        </span>
                        <InlineText text={l.kind === "equal" ? l.text : inline ? "" : l.text} inline={inline} kind={l.kind} />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        );
      })}
      {budget <= 0 ? (
        <div className="px-3 py-3 text-center text-[12px] text-slate-500">
          {t("compare.truncated", { count: maxLines })}
        </div>
      ) : null}
    </div>
  );
}

function InlineText({
  text,
  inline,
  kind,
}: {
  text: string;
  inline: InlineSeg[] | null;
  kind: "equal" | "insert" | "delete";
}): React.ReactElement {
  if (!inline || kind === "equal") {
    return (
      <span className={cn(kind === "delete" && "text-red-200/90", kind === "insert" && "text-emerald-200/90")}>
        {text}
      </span>
    );
  }
  return (
    <>
      {inline.map((seg, i) => {
        const hit = (kind === "delete" && seg.op === "delete") || (kind === "insert" && seg.op === "insert");
        return (
          <span
            key={i}
            className={cn(
              hit && kind === "delete" && "rounded-[2px] bg-red-500/30 text-red-100",
              hit && kind === "insert" && "rounded-[2px] bg-emerald-500/30 text-emerald-100",
              !hit && kind === "delete" && "text-red-200/70",
              !hit && kind === "insert" && "text-emerald-200/70",
            )}
          >
            {seg.text}
          </span>
        );
      })}
    </>
  );
}