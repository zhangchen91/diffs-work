/**
 * The desktop's diff pane.
 *
 * This is deliberately thin: the renderer itself is `ReviewDiff` from
 * `@diffs/diff-ui`, the same component any surface can mount. Writing a second
 * renderer here is what made this shell's diffs look different from the website
 * and the browser viewer; only the wiring stays local now.
 */
import * as React from "react";
import { ReviewDiff, type ReviewBlame, type ReviewLayout, type ReviewSelection } from "@diffs/diff-ui";
import type { RichHunk } from "@diffs/diff-ui";

export type DiffMode = ReviewLayout;

export function DiffView({
  hunks,
  file,
  mode,
  context,
  selected,
  onToggleRow,
  onToggleHunk,
  onExpandAll,
  blame,
  annotate,
  wrap,
  edits,
  onEditLine,
  minimap,
}: {
  hunks: RichHunk[];
  file: string;
  mode: DiffMode;
  context: number;
  selected: ReviewSelection;
  onToggleRow: (key: string) => void;
  onToggleHunk: (keys: string[]) => void;
  onExpandAll?: () => void;
  blame?: ReviewBlame[] | null;
  annotate?: boolean;
  /** Wrap long lines instead of scrolling sideways. */
  wrap?: boolean;
  /** Lines edited in place, keyed by new-side line number. */
  edits?: ReadonlyMap<number, string>;
  /** Change one line of the working file. */
  onEditLine?: (line: number, text: string) => void;
  /** Draw the minimap. */
  minimap?: boolean;
}): React.ReactElement {
  return (
    <div className={annotate ? "rd-host blame" : "rd-host"} style={{ display: "contents" }}>
      <ReviewDiff
        hunks={hunks}
        file={file}
        layout={mode}
        context={context}
        selection={selected}
        onToggleRow={onToggleRow}
        onToggleHunk={onToggleHunk}
        onExpandGap={onExpandAll}
        blame={annotate ? blame ?? null : null}
        wrap={wrap}
        minimap={minimap}
        edits={edits}
        onEditLine={onEditLine}
      />
    </div>
  );
}
