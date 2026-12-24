/**
 * The review renderer: the diff every surface shares.
 *
 * `HunkView` and `DiffPane` draw a diff well but take no interaction — they were
 * written for the website and the browser viewer, where a diff is something you
 * read. A review client needs the same diff to be something you *act* on: tick a
 * hunk, fold the unchanged runs, see who last touched a line.
 *
 * Rather than let each desktop shell grow its own renderer (which is exactly how
 * the website and the local viewer drifted apart before), the interactive layer
 * lives here, beside the read-only one, over the same row model and the same
 * highlighter. Any surface that wants review controls gets them by passing
 * callbacks; a surface that does not passes none and gets the same picture.
 *
 * Nothing here knows about git, files or a host. It draws hunks and reports
 * clicks.
 */
import * as React from "react";
import "./review-diff.css";
import { highlightSided } from "../lib/highlight";
import { colourFor, initials } from "../lib/blame-colour";
import { foldHunks, isFold, type ViewHunk, type ViewRow } from "../lib/fold";
import type { RichHunk, RichLine } from "./hunk-view";

/** Side-by-side or one column. */
export type ReviewLayout = "split" | "unified";

/** Which rows are ticked, keyed by `oldLine:newLine`. */
export type ReviewSelection = ReadonlySet<string>;

/** One blamed line, as `git blame` reports it. */
export interface ReviewBlame {
  line: number;
  sha: string;
  author: string;
  date: string;
  summary: string;
}

/** The stable key of a row, used by ticks and by the selection set. */
export function reviewRowKey(row: RichLine): string {
  return `${row.oldLine ?? ""}:${row.newLine ?? ""}`;
}

/** The keys of every changed row in one hunk. */
export function hunkKeys(hunk: RichHunk): string[] {
  return hunk.lines.filter((l) => l.kind !== "equal").map(reviewRowKey);
}

const ROW_HEIGHT = 20;

export interface ReviewDiffProps {
  hunks: RichHunk[];
  /** The path, for the highlighter to pick a grammar. */
  file: string;
  layout?: ReviewLayout;
  /** Unchanged lines kept on each side of a change. */
  context?: number;
  /** Ticked rows; empty or absent means no ticks are drawn. */
  selection?: ReviewSelection;
  /** Ticking a single row. */
  onToggleRow?: (key: string) => void;
  /** Ticking a whole hunk at once. */
  onToggleHunk?: (keys: string[]) => void;
  /** A click on the `⋯ N lines` row between two hunks. */
  onExpandGap?: () => void;
  /** Blame entries, one per line of the new side; absent turns the gutter off. */
  blame?: ReviewBlame[] | null;
  /** Draw the minimap beside the code. */
  minimap?: boolean;
  /** Draw the change ruler down the right edge. */
  ruler?: boolean;
  /** Wrap long lines instead of scrolling sideways. */
  wrap?: boolean;
  /** Edits made in place, keyed by new-side line number. */
  edits?: ReadonlyMap<number, string>;
  /** Editing one line; receiving the new text. */
  onEditLine?: (line: number, text: string) => void;
}

export function ReviewDiff({
  hunks,
  file,
  layout = "split",
  context = 3,
  selection,
  onToggleRow,
  onToggleHunk,
  onExpandGap,
  blame = null,
  minimap = true,
  ruler = true,
  wrap = false,
  edits,
  onEditLine,
}: ReviewDiffProps): React.ReactElement {
  const [expanded, setExpanded] = React.useState<Set<string>>(new Set());
  const [scroll, setScroll] = React.useState({ top: 0, height: 1 });
  const scroller = React.useRef<HTMLDivElement | null>(null);
  const showTicks = !!onToggleRow || !!onToggleHunk;

  const view: ViewHunk[] = React.useMemo(() => foldHunks(hunks, context, expanded), [hunks, context, expanded]);

  // Tokenise every row once. A fold row carries no text but keeps the index
  // aligned with the rendered order.
  const tokens = React.useMemo(() => {
    const items: Array<{ text: string; side: "old" | "new" | "both" }> = [];
    for (const h of view) {
      for (const r of h.rows) {
        if (isFold(r)) items.push({ text: "", side: "both" });
        else items.push({ text: r.text, side: rowSide(r) });
      }
    }
    return highlightSided(items, file);
  }, [view, file]);

  const flat = React.useMemo(() => {
    const out: Array<{ hunk: number; row: ViewRow }> = [];
    view.forEach((h, i) => h.rows.forEach((r) => out.push({ hunk: i, row: r })));
    return out;
  }, [view]);

  const totalHeight = flat.length * ROW_HEIGHT;

  const onScroll = React.useCallback(() => {
    const el = scroller.current;
    if (el) setScroll({ top: el.scrollTop, height: el.clientHeight });
  }, []);

  React.useEffect(() => {
    onScroll();
  }, [totalHeight, onScroll]);

  let tokenIndex = -1;

  return (
    <div className={"rd-wrap" + (wrap ? " wrap" : "")}>
      <div className="rd-scroll" ref={scroller} onScroll={onScroll}>
        <div className="rd-inner" style={{ height: totalHeight }}>
          {view.map((h, hi) => {
            const prevEnd = hi > 0 ? lastLine(view[hi - 1]!.rows) : null;
            const here = firstLine(h.rows);
            const hidden = prevEnd != null && here != null ? here - prevEnd - 1 : 0;
            const keys = hunkKeys(hunks[hi]!);
            const allTicked = keys.length > 0 && selection ? keys.every((k) => selection.has(k)) : false;
            return (
              <React.Fragment key={hi}>
                {hidden > 0 ? (
                  <button className="rd-gap" onClick={onExpandGap} title="展开这些行">
                    ⋯ {hidden} 行未改动
                  </button>
                ) : null}
                <div className={"rd-hunk" + (allTicked ? " staged" : keys.some((k) => !selection?.has(k)) ? " partial" : "")}>
                  <div className={"rd-header" + (allTicked ? " staged" : "")}>
                    {showTicks && keys.length > 0 && onToggleHunk ? (
                      <input
                        type="checkbox"
                        className="rd-hunk-tick"
                        checked={allTicked}
                        onChange={() => onToggleHunk(keys)}
                        title={allTicked ? "取消这个改动" : "选中整个改动"}
                      />
                    ) : null}
                    <span>{h.header}</span>
                  </div>
                  {h.rows.map((r, ri) => {
                    tokenIndex += 1;
                    const toks = tokens[tokenIndex] ?? [];
                    if (isFold(r)) {
                      return (
                        <button
                          key={`f${ri}`}
                          className="rd-fold"
                          style={{ height: ROW_HEIGHT * r.count }}
                          onClick={() =>
                            setExpanded((s) => {
                              const next = new Set(s);
                              next.add(r.id);
                              return next;
                            })
                          }
                          title="展开这段未改动的行"
                        >
                          ⋯ {r.count} 行未改动
                        </button>
                      );
                    }
                    return (
                      <Row
                        key={`r${ri}`}
                        row={r}
                        layout={layout}
                        tokens={toks}
                        blame={blame}
                        ticked={selection?.has(reviewRowKey(r)) ?? false}
                        canTick={showTicks && r.kind !== "equal"}
                        onToggle={onToggleRow ? () => onToggleRow(reviewRowKey(r)) : undefined}
                        edit={
                          onEditLine && r.newLine != null && r.kind !== "delete"
                            ? {
                                text: edits?.get(r.newLine),
                                begin: () => onEditLine(r.newLine!, r.text),
                                commit: (t) => onEditLine(r.newLine!, t),
                              }
                            : undefined
                        }
                      />
                    );
                  })}
                </div>
              </React.Fragment>
            );
          })}
        </div>
      </div>
      {ruler ? <Ruler flat={flat} scroll={scroll} totalHeight={totalHeight} /> : null}
      {minimap ? (
        <Minimap flat={flat} scroll={scroll} totalHeight={totalHeight} scroller={scroller} />
      ) : null}
    </div>
  );
}

/** One rendered row, in whichever layout. */
function Row({
  row,
  layout,
  tokens,
  blame,
  ticked,
  canTick,
  onToggle,
  edit,
}: {
  row: RichLine;
  layout: ReviewLayout;
  tokens: Array<{ text: string; style?: React.CSSProperties }>;
  blame: ReviewBlame[] | null;
  ticked: boolean;
  canTick: boolean;
  onToggle?: () => void;
  /** Present when this line can be edited. */
  edit?: { text?: string; begin: () => void; commit: (text: string) => void };
}): React.ReactElement {
  const side = rowSide(row);
  const tick = canTick ? (
    <input type="checkbox" className="rd-tick" checked={ticked} onChange={onToggle} tabIndex={-1} />
  ) : (
    <span className="rd-tick" />
  );

  if (layout === "unified") {
    return (
      <div className={"rd-row rd-unified" + tone(row.kind) + (ticked ? "" : " unticked")} style={{ height: ROW_HEIGHT }}>
        {tick}
        <span className="rd-no">{row.oldLine ?? ""}</span>
        <span className="rd-no">{row.newLine ?? ""}</span>
        <span className="rd-mark">{row.kind === "insert" ? "+" : row.kind === "delete" ? "-" : " "}</span>
        <span className="rd-code">
          {edit?.text !== undefined ? (
            <EditBox value={edit.text} onDone={edit.commit} />
          ) : (
            <span onDoubleClick={() => edit?.begin()}>
              <Tokens tokens={tokens} />
            </span>
          )}
        </span>
      </div>
    );
  }

  return (
    <div className={"rd-row rd-split" + (ticked ? "" : " unticked")} style={{ height: ROW_HEIGHT }}>
      <div className={"rd-cell rd-old" + tone(side === "new" ? "blank" : row.kind)}>
        {tick}
        <span className="rd-no">{row.oldLine ?? ""}</span>
        <span className="rd-mark">{side === "old" ? "-" : side === "both" ? " " : ""}</span>
        <span className="rd-code">{side !== "new" ? <Tokens tokens={tokens} /> : null}</span>
      </div>
      <div className={"rd-cell rd-new" + tone(side === "old" ? "blank" : row.kind)}>
        <Gutter blame={blame} row={row} />
        <span className="rd-no">{row.newLine ?? ""}</span>
        <span className="rd-mark">{side === "new" ? "+" : side === "both" ? " " : ""}</span>
        <span className="rd-code">
          {side === "old" ? null : edit?.text !== undefined ? (
            <EditBox value={edit.text} onDone={edit.commit} />
          ) : (
            <span onDoubleClick={() => edit?.begin()}>
              <Tokens tokens={tokens} />
            </span>
          )}
        </span>
      </div>
    </div>
  );
}

/**
 * A line being edited.
 *
 * Enter commits, Escape abandons, and blur commits — a change typed into a line
 * should not be lost by clicking elsewhere, which is the failure mode of an
 * editor that only listens for Enter.
 */
function EditBox({ value, onDone }: { value: string; onDone: (text: string) => void }): React.ReactElement {
  const [text, setText] = React.useState(value);
  const done = React.useRef(false);
  const commit = () => {
    if (done.current) return;
    done.current = true;
    onDone(text);
  };
  return (
    <input
      autoFocus
      className="rd-edit"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.preventDefault();
          commit();
        } else if (e.key === "Escape") {
          e.preventDefault();
          done.current = true;
          onDone(value);
        }
      }}
      onBlur={commit}
    />
  );
}

function Tokens({ tokens }: { tokens: Array<{ text: string; style?: React.CSSProperties }> }): React.ReactElement {
  return (
    <>
      {tokens.map((t, i) => (
        <span key={i} style={t.style}>
          {t.text}
        </span>
      ))}
    </>
  );
}

/** Who last touched this line, when blame is on. */
function Gutter({ blame, row }: { blame: ReviewBlame[] | null; row: RichLine }): React.ReactElement {
  if (!blame || row.newLine == null) return <span className="rd-gutter" />;
  const hit = blame[row.newLine - 1];
  if (!hit) return <span className="rd-gutter" />;
  const prev = row.newLine > 1 ? blame[row.newLine - 2] : undefined;
  const sameRun = prev?.sha === hit.sha;
  return (
    <span className="rd-gutter" title={`${hit.author} · ${hit.date} · ${hit.sha}\n${hit.summary}`}>
      <span className="rd-gutter-bar" style={{ background: colourFor(hit.author) }} />
      {sameRun ? null : (
        <span className="rd-gutter-label" style={{ color: colourFor(hit.author) }}>
          {initials(hit.author)}
        </span>
      )}
    </span>
  );
}

/** The change ruler: where the changes are down a long file. */
function Ruler({
  flat,
  scroll,
  totalHeight,
}: {
  flat: Array<{ row: ViewRow }>;
  scroll: { top: number; height: number };
  totalHeight: number;
}): React.ReactElement {
  const marks = React.useMemo(() => {
    if (totalHeight === 0) return [];
    return flat
      .map((f, i) => ({ kind: isFold(f.row) ? "context" : f.row.kind, at: i / flat.length }))
      .filter((m) => m.kind === "insert" || m.kind === "delete");
  }, [flat, totalHeight]);
  const visible = totalHeight > 0 ? Math.min(1, scroll.height / totalHeight) : 1;
  const top = totalHeight > 0 ? scroll.top / totalHeight : 0;
  return (
    <div className="rd-ruler">
      {marks.map((m, i) => (
        <span key={i} className={"rd-mark-dot " + (m.kind === "insert" ? "add" : "del")} style={{ top: `${m.at * 100}%` }} />
      ))}
      <span className="rd-viewport" style={{ top: `${top * 100}%`, height: `${visible * 100}%` }} />
    </div>
  );
}

/** The file in miniature, one bar per row. */
function Minimap({
  flat,
  scroll,
  totalHeight,
  scroller,
}: {
  flat: Array<{ row: ViewRow }>;
  scroll: { top: number; height: number };
  totalHeight: number;
  scroller: React.RefObject<HTMLDivElement | null>;
}): React.ReactElement | null {
  if (flat.length === 0) return null;
  const visible = totalHeight > 0 ? Math.min(1, scroll.height / totalHeight) : 1;
  const top = totalHeight > 0 ? scroll.top / totalHeight : 0;
  const capacity = Math.max(60, Math.floor(Math.max(scroll.height, 120) / 2));
  const step = Math.max(1, Math.ceil(flat.length / capacity));
  const bars: Array<{ kind: string; indent: number }> = [];
  for (let i = 0; i < flat.length; i += step) {
    const row = flat[i]!.row;
    if (isFold(row)) {
      bars.push({ kind: "fold", indent: 0 });
      continue;
    }
    const text = row.text ?? "";
    bars.push({ kind: row.kind, indent: text.length - text.trimStart().length });
  }
  return (
    <div
      className="rd-minimap"
      title="小地图：点一下跳到那个位置"
      onClick={(e) => {
        const el = scroller.current;
        if (!el) return;
        const rect = e.currentTarget.getBoundingClientRect();
        el.scrollTop = ((e.clientY - rect.top) / rect.height) * totalHeight - el.clientHeight / 2;
      }}
    >
      {bars.map((b, i) => (
        <span
          key={i}
          className={
            "rd-mm-bar rd-mm-" +
            (b.kind === "insert" ? "add" : b.kind === "delete" ? "del" : b.kind === "fold" ? "fold" : "ctx")
          }
          style={{ marginLeft: Math.min(b.indent, 12), width: `${Math.min(100, 30 + (b.kind === "equal" ? 40 : 60))}%` }}
        />
      ))}
      <span className="rd-mm-viewport" style={{ top: `${top * 100}%`, height: `${Math.max(visible * 100, 3)}%` }} />
    </div>
  );
}

function rowSide(row: RichLine): "old" | "new" | "both" {
  if (row.kind === "delete") return "old";
  if (row.kind === "insert") return "new";
  return "both";
}

function tone(kind: string): string {
  if (kind === "insert") return " add";
  if (kind === "delete") return " del";
  if (kind === "blank") return " blank";
  return "";
}

/** The first new/old line number a hunk shows, for the "N lines hidden" count. */
function firstLine(rows: ViewRow[]): number | null {
  for (const r of rows) {
    if (!isFold(r)) return r.newLine ?? r.oldLine ?? null;
  }
  return null;
}

/** The last new/old line number a hunk shows. */
function lastLine(rows: ViewRow[]): number | null {
  for (let i = rows.length - 1; i >= 0; i -= 1) {
    const r = rows[i]!;
    if (!isFold(r)) return r.newLine ?? r.oldLine ?? null;
  }
  return null;
}
