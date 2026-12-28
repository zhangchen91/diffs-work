/**
 * The statistic line, as every surface draws it.
 *
 * The site and the desktop each spelled this out for themselves — one with i18n
 * keys, one with the Chinese words inline — so the same file could read `+17/-17`
 * here and `+17 / −17` there, and a change to one left the other behind. Both
 * render this component now.
 */
import * as React from "react";

/** The engine's own tally, as `SemDiffResult` carries it. */
export interface OperationCounts {
  inserts?: number;
  deletes?: number;
  updates?: number;
  moves?: number;
}

/** The mark for each operation, as the Excel view draws them. */
export interface OperationLabels {
  insert: string;
  delete: string;
  update: string;
  move: string;
  /** What to show when the engine reported nothing. */
  none: string;
}

/** `+` added, `-` removed, `~` changed, `✥` moved — the sheet's own marks. */
const MARKS: OperationLabels = { insert: "+", delete: "-", update: "~", move: "✥", none: "—" };

/**
 * The four operations the engine counts.
 *
 * A moved block is four changed lines but one move, and a reformat is every line
 * and no semantic change at all — so this is a different figure from the line
 * counts and both are worth printing.
 */
export function operationText(counts: OperationCounts | null | undefined, labels: OperationLabels = MARKS): string {
  if (!counts) return labels.none;
  const parts = [
    counts.inserts ? `${labels.insert}${counts.inserts}` : "",
    counts.deletes ? `${labels.delete}${counts.deletes}` : "",
    counts.updates ? `${labels.update}${counts.updates}` : "",
    counts.moves ? `${labels.move}${counts.moves}` : "",
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(" / ") : labels.none;
}

/**
 * One comparison's figures: line counts, the four operations, the block count.
 *
 * `blocks` is optional because the header sums a whole repository, where the
 * engine has no single result to count blocks in.
 */
export function StatFigures({
  added,
  removed,
  operations,
  blocks,
  labels = MARKS,
  className,
}: {
  added: number;
  removed: number;
  operations?: OperationCounts | null;
  blocks?: number;
  labels?: OperationLabels;
  className?: string;
}): React.ReactElement {
  return (
    <span className={className} data-testid="stat-figures">
      <span title="按行统计">
        <span className="text-[#07c480]">+{added}</span>
        <span className="opacity-50"> / </span>
        <span className="text-[#ff2e3f]">-{removed}</span>
      </span>
      {operations ? (
        <span title="语义操作：新增 / 删除 / 修改 / 移动">
          {(() => {
            const marks: Array<[number | undefined, string, string]> = [
              [operations.inserts, labels.insert, "text-[#07c480]"],
              [operations.deletes, labels.delete, "text-[#ff2e3f]"],
              [operations.updates, labels.update, "text-[#f59e0b]"],
              [operations.moves, labels.move, "text-[#a78bfa]"],
            ];
            const shown = marks.filter(([n]) => n);
            if (shown.length === 0) return null;
            return (
              <>
                <span className="opacity-50"> · </span>
                {shown.map(([n, mark, tone], i) => (
                  <React.Fragment key={mark}>
                    {i > 0 ? <span className="opacity-50"> / </span> : null}
                    <span className={tone}>
                      {mark}
                      {n}
                    </span>
                  </React.Fragment>
                ))}
              </>
            );
          })()}
        </span>
      ) : null}
      {blocks !== undefined ? (
        <>
          <span className="opacity-50"> · </span>
          {blocks} 处
        </>
      ) : null}
    </span>
  );
}
