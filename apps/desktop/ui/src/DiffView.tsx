/**
 * The desktop's diff pane.
 *
 * This is deliberately thin: the renderer itself is `RichHunkView` from
 * `@diffs/diff-ui` — the very component the website mounts. Writing a second
 * renderer here is what made this shell's diffs look different from the site;
 * only the wiring stays local.
 */
import * as React from "react";
import { RichHunkView, SemanticSplitPierre, UnifiedSemanticView, type RowBlock, type Excluded } from "@diffs/diff-ui";


import type { RichHunk } from "@diffs/diff-ui";

/** Side-by-side or one column. */
export type DiffMode = "split" | "unified";

/** One blamed line, as `git blame` reports it. */
interface ReviewBlame {
  line: number;
  sha: string;
  author: string;
  date: string;
  summary: string;
}

/** The rows that go into the commit, keyed by `old:new`. */
type ReviewSelection = ReadonlySet<string>;

export function DiffView({
  hunks,
  file,
  mode,
  selected,
  onToggleRow,
  excluded,
  onToggleBlock,
  blame,
  annotate,
  wrap,
  sem,
  beforeText,
  afterText,
  edits,
  onEditLine,
  folded,
  onToggleFold,
}: {
  hunks: RichHunk[];
  file: string;
  mode: DiffMode;
  selected: ReviewSelection;
  onToggleRow: (row: { left?: { line: number }; right?: { line: number } }) => void;
  /** Toggle a whole change block. */
  onToggleBlock: (block: RowBlock) => void;
  /** Lines out of the commit, by side. */
  excluded: Excluded;
  blame?: ReviewBlame[] | null;
  annotate?: boolean;
  /** Wrap long lines instead of scrolling sideways. */
  wrap?: boolean;
  /** The engine's semantic result; `DiffPane` renders it as the website does. */
  sem?: unknown;
  /** Both sides of the file, which the semantic split needs for its AST pass. */
  beforeText?: string;
  afterText?: string;
  /** Lines edited in place, keyed by new-side line number. */
  edits?: ReadonlyMap<number, string>;
  /** Change one line of the working file. */
  onEditLine?: (line: number, text: string) => void;
  /** Hunks folded shut, by index. */
  folded?: ReadonlySet<number>;
  /** Fold or unfold one hunk. */
  onToggleFold?: (index: number) => void;
}): React.ReactElement {
  // The same renderer the website mounts. Its own three-column table is what
  // makes a file read the same in both windows; the review controls are passed
  // in and ignored by any caller that does not want them.
  // Both layouts now come from the site: `UnifiedSemanticView` for one column,
  // `SemanticSplitPierre` for two. Matching the metrics of a different component
  // was never going to make the windows agree.
  if (mode === "split" && sem) {
    // Rows here are keyed `${old}:${new}:da` / `e${old}:${new}`; the selection is
    // keyed `${old}:${new}`. Translate on the way in and out, or a tick lands
    // somewhere the selection never looks.
    return (
      <SemanticSplitPierre
        sem={sem as never}
        file={file}
        wrap={wrap ? "wrap" : "nowrap"}
        beforeText={beforeText}
        afterText={afterText}
        ticks={{ excluded, onToggleBlock }}
        blame={annotate ? (blame ?? null) : null}
      />
    );
  }
  if (mode === "unified" && sem) {
    return (
      <UnifiedSemanticView
        sem={sem as never}
        file={file}
        wrap={wrap ? "wrap" : "nowrap"}
        ticks={{ excluded, onToggleBlock }}
        blame={annotate ? (blame ?? null) : null}
      />
    );
  }
  return (
    <RichHunkView
      hunks={hunks}
      doc="code"
      file={file}
      review={{
        split: mode === "split",
        // The fallback draws whatever line diff survived; it keeps the key model
        // because its rows are not the semantic model's rows.
        selection: selected,
        onToggleRow: (key: string) => onToggleRow({}),
        onToggleHunk: () => undefined,
        folded,
        onToggleFold,
        blame: annotate ? (blame ?? null) : null,
        onEditLine,
        edits,
      }}
    />
  );
}
