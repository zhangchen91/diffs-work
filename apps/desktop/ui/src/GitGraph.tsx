/**
 * The commit graph, drawn as one SVG for the whole column.
 *
 * DiffCode draws each row's lanes in its own AppKit layer, which means a graph
 * of a thousand rows is a thousand views. This is one `<svg>` per list: the
 * lanes are paths, the rows are hit areas, and the browser scrolls it natively.
 * That is what lets the graph stay smooth on a long history without the
 * lazy-row bookkeeping the per-row approach needs.
 *
 * Beyond what DiffCode lists, every row also carries its own change count and
 * the branches that contain it, so the graph answers "which branch is this and
 * how big was it" without opening the commit.
 */
import * as React from "react";
import { commitEmoji, relativeDate } from "./change-model";
import type { GraphRow } from "./git";

const LANE_W = 14;
const ROW_H = 22;

/** Lane colours, cycled. Muted enough to read over a dark background. */
const LANE_COLORS = ["#4da3ff", "#3fb950", "#d29922", "#a58bff", "#e06c9f", "#39c5cf", "#e3b341"];

interface Props {
  rows: GraphRow[];
  selected: string | null;
  onSelect: (sha: string) => void;
  /** Open the commit's menu at a point. */
  onMenu?: (sha: string, x: number, y: number) => void;
  /** Commits the upstream does not have yet. */
  unpushed?: ReadonlySet<string>;
}


export function GitGraph({ rows, selected, onSelect, onMenu, unpushed }: Props): React.ReactElement {
  const width = Math.max(1, ...rows.map((r) => r.width)) * LANE_W + 8;

  // Index rows by short sha so an edge can find where its parent sits.
  const rowAt = React.useMemo(() => {
    const map = new Map<string, number>();
    rows.forEach((r, i) => map.set(r.short, i));
    return map;
  }, [rows]);

  const edges: React.ReactElement[] = [];
  rows.forEach((row, i) => {
    for (const parent of row.parents) {
      const target = rowAt.get(parent);
      if (target == null || target <= i) continue;
      const fromX = row.lane * LANE_W + 4;
      const fromY = i * ROW_H + ROW_H / 2;
      const toX = rows[target].lane * LANE_W + 4;
      const toY = target * ROW_H + ROW_H / 2;
      // A straight line on the same lane, a curve otherwise: the same shape a
      // reader expects, and it stays legible where two branches cross.
      const d =
        fromX === toX
          ? `M ${fromX} ${fromY} L ${toX} ${toY}`
          : `M ${fromX} ${fromY} C ${fromX} ${(fromY + toY) / 2}, ${toX} ${(fromY + toY) / 2}, ${toX} ${toY}`;
      edges.push(
        <path
          key={`${row.short}-${parent}`}
          d={d}
          fill="none"
          stroke={LANE_COLORS[row.lane % LANE_COLORS.length]}
          strokeWidth={1.6}
          opacity={0.75}
        />,
      );
    }
  });

  return (
    <div className="graph">
      <div className="graph-scroll">
        <div className="graph-body" style={{ height: rows.length * ROW_H }}>
          <svg className="graph-svg" width={width} height={rows.length * ROW_H} aria-hidden="true">
            {edges}
            {rows.map((row, i) => {
              const cx = row.lane * LANE_W + 4;
              const cy = i * ROW_H + ROW_H / 2;
              const isHead = row.refs.some((r) => r.startsWith("HEAD"));
              return (
                <circle
                  key={row.short}
                  cx={cx}
                  cy={cy}
                  r={isHead ? 4.5 : 3.5}
                  fill={isHead ? "#ffffff" : LANE_COLORS[row.lane % LANE_COLORS.length]}
                  stroke={row.parents.length > 1 ? "#0b0f14" : "none"}
                  strokeWidth={row.parents.length > 1 ? 1.5 : 0}
                />
              );
            })}
          </svg>
          <div className="graph-rows" style={{ marginLeft: width }}>
            {rows.map((row, i) => (
              <button
                key={row.short}
                className={"graph-row" + (row.sha === selected ? " active" : "")}
                style={{ height: ROW_H }}
                onClick={() => onSelect(row.sha)}
                onContextMenu={(e) => {
                  e.preventDefault();
                  onMenu?.(row.sha, e.clientX, e.clientY);
                }}
                title={`${row.short} · ${row.author} · ${row.date}`}
              >
                <span className="g-refs">
                  {row.refs.slice(0, 2).map((r) => (
                    <span
                      key={r}
                      className={
                        "g-ref" +
                        (r.startsWith("HEAD") ? " head" : r.includes("/") ? " remote" : " branch")
                      }
                    >
                      {r}
                    </span>
                  ))}
                  {row.refs.length > 2 ? (
                    <span className="g-ref more" title={row.refs.join("\n")}>
                      +{row.refs.length - 2}
                    </span>
                  ) : null}
                </span>
                <span className="g-subject">{commitEmoji(row.subject)}</span>
                <span className="g-meta">
                  {/* A merge is the one commit whose shape a reader needs before
                      its message; the reference client marks it with an icon. */}
                  {row.parents.length > 1 ? <span className="g-merge" title="合并提交">⤳</span> : null}
                  {unpushed?.has(row.sha) ? (
                    <span className="g-unpushed" title="还没推送到远端">↑</span>
                  ) : null}
                  <span className="g-author">{row.author}</span>
                  <span className="g-sha">{row.short}</span>
                  <span className="g-date" title={row.date}>
                    {relativeDate(row.date)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
