/**
 * The split-diff model, built to Pierre's contract.
 *
 * Pierre (`diffs-container`, the renderer behind sem-jiff's review UI) draws a two-column diff
 * from a row model where every row says three things:
 *
 *   - `type` — `context` / `change-addition` / `change-deletion` / `change-edited` /
 *     `change-moved`, which decides the row background and the gutter mark;
 *   - `line` and `altLine` — the number on each side, `data-line` and `data-alt-line`;
 *   - spans carrying character offsets (`data-char`), so a word-level mark is a range of
 *     characters rather than a re-rendered string.
 *
 * The alignment between the two columns is Pierre's as well: a deletion run and the addition run
 * that follows it are paired line by line, so the two columns never drift, and a row that exists
 * on one side only leaves a blank cell on the other.
 *
 * What this module adds is the CONNECTOR: when a block moved (or a line was edited in place), a
 * curved band is drawn in the gutter between the two columns, from where the text was to where it
 * is now. Pierre draws it as an SVG path; the geometry is worked out here so the same shape can be
 * drawn by any surface (the website, the extension panel, the terminal).
 *
 * Everything here is a pure function over the kernel's hunks: no React, so the website, the browser
 * extension and the plugins share one implementation instead of three that drift.
 */

/** Where a line sits on one side of the comparison. */
export interface SidedLine {
  /** 1-based line number on this side. */
  line: number;
  text: string;
  /** Which hunk/language the line belongs to, for syntax colouring. */
  side: "old" | "new";
}

/** One row of the two-column view: what Pierre calls a line. */
export interface SplitRow {
  /** The row's own id, stable across re-renders. */
  key: string;
  type: "context" | "add" | "del" | "edit" | "move" | "move-edit" | "renamed" | "inlined" | "extracted";
  /** The old side; absent when this row only exists in the new file. */
  left?: SidedLine;
  /** The new side; absent when this row only exists in the old file. */
  right?: SidedLine;
  /**
   * Marks this row as one end of a connector. `from` rows sit on the old side, `to` rows on the
   * new one, and the id ties them together so the gutter can draw one band for the pair.
   */
  connector?: { id: string; end: "from" | "to" };
  /** Which hunk this row came from, so a block tick can cover the whole change. */
  hunk?: number;
  /** Extracted body line that was paired with an existing source line — relocated, not new. */
  sameAsSource?: boolean;
  /** Text this row replaced, when the original row was reused by extraction. Inline marks are
   *  computed against it so the edit at the call site keeps its `0 → sumItems(...)` highlight. */
  markFrom?: string;
  /** The new text that replaced this row's left half (mirror of `markFrom` on the left row). */
  replacedBy?: string;
}

/** A foldable block of pure moves: collapsed by default, expandable on click. */
export interface MoveFold {
  id: string;
  count: number;
  rowKeys: string[];
  oldRange: { start: number; end: number };
  newRange: { start: number; end: number };
}

/** A band in the gutter between the columns: where a block used to be and where it is now. */
export interface Connector {
  id: string;
  kind: "moved" | "modified";
  /** How the band should be coloured. */
  tone: "move" | "edit";
}

/** The kernel's semantic diff, in the shape this module consumes. */
export interface SemHunkLike {
  operation: "insert" | "delete" | "update" | "move" | "reformatted" | "renamed";
  lines: Array<{
    kind: "ctx" | "del" | "ins" | "upd-del" | "upd-ins" | "move";
    oldNo: number | null;
    newNo: number | null;
    text: string;
    segments?: Array<{ op: "same" | "ins" | "del"; text: string }> | null;
  }>;
}

/** A word-level mark: which characters of a line changed, and how. */
export interface CharMark {
  op: "ins" | "del";
  /** Character offset within the line's `text`. */
  start: number;
  /** Character count. */
  length: number;
}

/**
 * Split one line's inline segments into character offsets.
 *
 * The segments are a token stream (`same` / `ins` / `del` runs); the view wants `[start, length)`
 * so it can paint a range without re-deriving the text. Offsets are into the OLD text for `del`
 * marks and into the NEW text for `ins` marks — the two sides have different text, and a mark on
 * one side cannot be expressed as an offset into the other.
 */
export function charMarks(segments: Array<{ op: "same" | "ins" | "del"; text: string }> | null | undefined): {
  old: CharMark[];
  new: CharMark[];
} {
  const old: CharMark[] = [];
  const new_: CharMark[] = [];
  if (!segments?.length) return { old, new: new_ };
  let oldAt = 0;
  let newAt = 0;
  for (const seg of segments) {
    const len = seg.text.length;
    if (seg.op === "same") {
      oldAt += len;
      newAt += len;
    } else if (seg.op === "del") {
      old.push({ op: "del", start: oldAt, length: len });
      oldAt += len;
    } else {
      new_.push({ op: "ins", start: newAt, length: len });
      newAt += len;
    }
  }
  return { old, new: new_ };
}

/**
 * Generate minimal character-level CharMarks by diffing two lines.
 *
 * Used only for rows where the kernel gave no segments (plain del/ins pairs). Character-level
 * LCS matters: the old token-level version grouped `get_output(script):` into one token, so
 * adding `, expanded` struck the entire call — and a `??`/`>=` precedence slip made it prefer
 * deletion, blanketing the rest of the line. The kernel's own segments are character runs, so
 * this fallback must produce the same granularity or the two paths disagree visibly.
 */
export function wordDiffMarks(oldText: string, newText: string): { old: CharMark[]; new: CharMark[] } {
  const a = Array.from(oldText);
  const b = Array.from(newText);
  const m = a.length, n = b.length;
  // One row per old char; Uint16Array keeps this cheap for the short lines diff views show.
  const dp: Uint16Array[] = Array.from({ length: m + 1 }, () => new Uint16Array(n + 1));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j]
        ? dp[i + 1][j + 1] + 1
        : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rawOld: CharMark[] = [];
  const rawNew: CharMark[] = [];
  let i = 0, j = 0;
  while (i < m && j < n) {
    if (a[i] === b[j]) { i++; j++; continue; }
    // Prefer the path that keeps the longer common subsequence; on a tie, delete then insert
    // so a replacement reads as "old struck, new added" rather than shifting the whole line.
    if (dp[i + 1][j] >= dp[i][j + 1]) rawOld.push({ op: "del", start: i++, length: 1 });
    else rawNew.push({ op: "ins", start: j++, length: 1 });
  }
  while (i < m) rawOld.push({ op: "del", start: i++, length: 1 });
  while (j < n) rawNew.push({ op: "ins", start: j++, length: 1 });
  // Merge adjacent single-char marks into runs so the renderer paints one span per change.
  const merge = (marks: CharMark[]): CharMark[] => {
    const out: CharMark[] = [];
    for (const mark of marks) {
      const last = out[out.length - 1];
      if (last && last.start + last.length === mark.start) last.length += mark.length;
      else out.push({ ...mark });
    }
    return out;
  };
  return { old: merge(rawOld), new: merge(rawNew) };
}

/** A run of rows between two context rows — the unit `alignSplitRows` pairs up. */
interface Run {
  dels: SidedLine[];
  adds: SidedLine[];
  /** The connector this run belongs to, copied onto both ends. */
  connector?: SplitRow["connector"];
}

/**
 * Turn the kernel's hunks into two-column rows.
 *
 * The rules, in the order they are applied:
 *
 * 1. Lines the kernel reported as a `move` are `change-moved` rows shown on BOTH sides — the text
 *    is unchanged, only its position. They carry a connector so the gutter shows where it came
 *    from.
 * 2. An `upd-del` immediately followed by an `upd-ins` is one `change-edited` row: the old text on
 *    the left, the new on the right, with the word-level marks between them. This is what makes a
 *    reworded line read as one line rather than a deletion and an unrelated addition.
 * 3. Any other deletion runs ahead of the additions that follow it, paired one to one. Unpaired
 *    lines keep a blank cell opposite, so the two columns stay level.
 * 4. Context lines pair on both sides by their own numbers.
 *
 * Rows are emitted in NEW-file order (a deleted line sits where its old number would fall), so the
 * reader can follow the document top to bottom.
 */
export function alignSplitRows(hunks: SemHunkLike[]): { rows: SplitRow[]; connectors: Connector[]; folds: MoveFold[] } {
  // Flatten, remembering each line's hunk so a move can be connected to where it came from.
  const flatten: Array<{
    l: SemHunkLike["lines"][number];
    op: SemHunkLike["operation"];
    hunkIndex: number;
  }> = [];
  hunks.forEach((h, hunkIndex) => {
    for (const l of h.lines) flatten.push({ l, op: h.operation, hunkIndex });
  });

  // Read the comparison in FILE order, not in the order the kernel emitted its hunks. The kernel
  // lists a relocated block first (it is a `move` hunk), so unsorted output put the moved rows
  // above line 1 and the document read backwards. A new-side number is the position; a deletion
  // has none, so it takes the next new-side number after it — where the reader would look for it.
  /**
   * A line's position in the NEW file, with deletions placed where the reader expects them.
   *
   * A deletion has no new-side number. Ranking it by its OLD number put it at the end of the
   * document whenever the old numbering was ahead of the new one — measured on the Rust sample,
   * where a removed `if` at old line 3 sorted after new line 10 and every following old number
   * was wrong relative to the new column. A deletion inherits the next new-side number that
   * follows it in its own hunk, offset by a fraction so it sits directly above the line that
   * replaced it.
   */
  const newNoOf: number[] = new Array(flatten.length).fill(0);
  {
    // Walk backwards so a run of deletions all inherit the same following new number.
    let carry = 0;
    for (let i = flatten.length - 1; i >= 0; i -= 1) {
      const n = flatten[i].l.newNo;
      if (n != null && n > 0) carry = n;
      newNoOf[i] = carry;
    }
  }
  const rankOf = (i: number): [number, number] => {
    const l = flatten[i].l;
    if (l.newNo != null) return [l.newNo, 1];
    const next = newNoOf[i];
    if (next > 0) return [next, 0];
    // A trailing deletion with nothing after it goes to the end of its own side.
    return [Number.MAX_SAFE_INTEGER, l.oldNo ?? i];
  };
  const order = flatten.map((_, i) => i);
  order.sort((a, b) => {
    const [ra, ia] = rankOf(a);
    const [rb, ib] = rankOf(b);
    return ra - rb || ia - ib || flatten[a].hunkIndex - flatten[b].hunkIndex;
  });
  const sorted = order.map((i) => flatten[i]);
  flatten.length = 0;
  flatten.push(...sorted);

  // A move hunk names both ends. Pair its `from` lines with its `to` lines by their order inside
  // the hunk: the kernel lists them together, and the nth deleted row is the nth relocated row.
  const movedFromIds = new Map<string, string>();
  const connectors: Connector[] = [];
  const moveIds = new Map<number, string>();
  // Line number → the hunk that line came from, either side.
  const hunkByOld = new Map<number, number>();
  const hunkByNew = new Map<number, number>();
  for (const f of flatten) {
    if (f.l.oldNo != null) hunkByOld.set(f.l.oldNo, f.hunkIndex);
    if (f.l.newNo != null) hunkByNew.set(f.l.newNo, f.hunkIndex);
  }
  const hunkOf = (row: SplitRow): number => {
    const o = row.left?.line;
    const n = row.right?.line;
    return (o != null ? hunkByOld.get(o) : undefined) ?? (n != null ? hunkByNew.get(n) : undefined) ?? 0;
  };
  for (const { op, hunkIndex, l } of flatten) {
    if (op !== "move" || l.kind !== "move") continue;
    if (!moveIds.has(hunkIndex)) {
      const id = `mv-${hunkIndex}`;
      moveIds.set(hunkIndex, id);
      connectors.push({ id, kind: "moved", tone: "move" });
    }
  }

  const rows: SplitRow[] = [];
  /**
   * A line's position, as a dedup key. The kernel repeats a moved line inside the surrounding
   * update hunk, once as `move` (with the connector) and once as plain context — the same physical
   * line, drawn twice. Keying on the position alone makes the move row win, because it is emitted
   * from the move hunk and claimed first; keying on the row's own key let both through.
   */
  const positionKey = (row: SplitRow): string | null =>
    row.left && row.right ? `p${row.left.line}:${row.right.line}` : null;
  const claimed = new Set<string>();
  /** Positions where a move row was already pushed — an edit row at the same position must NOT be
   *  dropped, because the merge step needs both to produce a `move-edit` row with word marks. */
  const movePositions = new Set<string>();
  const pushRow = (row: SplitRow) => {
    // Every row knows which hunk it came from; a block tick needs the group.
    if (row.hunk === undefined) row.hunk = hunkOf(row);
    const pk = positionKey(row);
    if (pk && claimed.has(pk)) {
      // Allow an edit row through even if a move row already claimed this position.
      if (row.type === "edit" && movePositions.has(pk)) {
        rows.push(row);
        return;
      }
      return;
    }
    if (pk) {
      claimed.add(pk);
      if (row.type === "move") movePositions.add(pk);
    }
    rows.push(row);
  };

  const run: Run = { dels: [], adds: [] };
  /** `upd-del` lines waiting for the `upd-ins` that completes the edit. */
  const updDelQueue: SidedLine[] = [];
  /**
   * Token-level similarity between two strings. Returns 0–1. Used to decide whether a del+ins
   * pair is a genuine edit (same line, reworded) or a complete replacement (different lines that
   * happen to be adjacent). sem-jiff uses a similar threshold: below ~30% shared tokens, the two
   * lines are treated as separate operations, not one edit.
   */
  const tokenSimilarity = (a: string, b: string): number => {
    const ta = a.match(/\S+/g) ?? [];
    const tb = b.match(/\S+/g) ?? [];
    if (!ta.length && !tb.length) return 1;
    if (!ta.length || !tb.length) return 0;
    const setB = new Set(tb);
    const shared = ta.filter(t => setB.has(t)).length;
    return shared / Math.max(ta.length, tb.length);
  };

  const flush = () => {
    if (!run.dels.length && !run.adds.length) return;
    // Pair dels with adds, but only when they look like the same line reworded. A complete
    // replacement (e.g. `function addUser(...)` → `interface User {`) shares almost no tokens
    // and must stay as separate del + ins rows — otherwise the reader sees "~" (edit) where
    // sem-jiff shows "−" (delete) + "+" (add), which is the correct granularity.
    const paired: Array<{ left?: SidedLine; right?: SidedLine }> = [];
    const usedAdds = new Set<number>();
    for (const left of run.dels) {
      let bestIdx = -1;
      let bestSim = 0;
      for (let j = 0; j < run.adds.length; j++) {
        if (usedAdds.has(j)) continue;
        const sim = tokenSimilarity(left.text, run.adds[j].text);
        if (sim > bestSim) { bestSim = sim; bestIdx = j; }
      }
      if (bestIdx >= 0 && bestSim >= 0.3) {
        paired.push({ left, right: run.adds[bestIdx] });
        usedAdds.add(bestIdx);
      } else {
        paired.push({ left });
      }
    }
    for (let j = 0; j < run.adds.length; j++) {
      if (!usedAdds.has(j)) paired.push({ right: run.adds[j] });
    }
    for (const { left, right } of paired) {
      pushRow({
        key: `${left?.line ?? ""}:${right?.line ?? ""}`,
        type: left && right ? "edit" : left ? "del" : "add",
        left,
        right,
        connector: run.connector,
      });
    }
    run.dels = [];
    run.adds = [];
  };

  /** The new-side number a deleted line should sort at: the next new line that follows it. */
  let lastNew = 0;
  /** The hunk the pending run belongs to. A run never spans two hunks: an insertion hunk and a
   *  deletion hunk are separate operations, and pairing across them would invent an edit. */
  let runHunk = -1;
  for (const { l, op, hunkIndex } of flatten) {
    if (hunkIndex !== runHunk) {
      flush();
      runHunk = hunkIndex;
    }
    if (l.kind === "upd-del") {
      // Queue it, tagged so the matching `upd-ins` can claim it. Queuing it as a plain deletion
      // would let an unrelated addition pair with it — which is what put "// gone" opposite a
      // comment that had nothing to do with it.
      updDelQueue.push({ line: l.oldNo ?? 0, text: l.text, side: "old" });
      continue;
    }
    if (l.kind === "upd-ins") {
      // The kernel emits an edit as `upd-del` immediately followed by `upd-ins`. Claim the queued
      // deletion and emit ONE edited row, so the two halves cannot be separated by an unrelated
      // addition from the same hunk.
      const left = updDelQueue.pop();
      const right: SidedLine | undefined = l.newNo == null ? undefined : { line: l.newNo, text: l.text, side: "new" };
      // Any deletions still queued ahead of this edit are genuine removals; flush them first so
      // the columns keep their order.
      if (updDelQueue.length) {
        for (const d of updDelQueue.splice(0)) run.dels.push(d);
      }
      flush();
      const id = `ed-${hunkIndex}-${l.newNo ?? left?.line ?? 0}`;
      if (!connectors.some((c) => c.id === id)) connectors.push({ id, kind: "modified", tone: "edit" });
      pushRow({
        key: `${left?.line ?? ""}:${l.newNo ?? ""}`,
        type: "edit",
        left,
        right,
        connector: { id, end: "from" },
      });
      if (l.newNo != null) lastNew = Math.max(lastNew, l.newNo);
      continue;
    }
    if (l.kind === "move") {
      const id = op === "move" ? moveIds.get(hunkIndex) ?? `mv-${hunkIndex}` : undefined;
      if (id && !connectors.some((c) => c.id === id)) connectors.push({ id, kind: "moved", tone: "move" });
      pushRow({
        key: `${l.oldNo ?? ""}:${l.newNo ?? ""}`,
        type: "move",
        left: l.oldNo == null ? undefined : { line: l.oldNo, text: l.text, side: "old" },
        right: l.newNo == null ? undefined : { line: l.newNo, text: l.text, side: "new" },
        connector: id ? { id, end: "from" } : undefined,
      });
      if (l.newNo != null) lastNew = Math.max(lastNew, l.newNo);
      continue;
    }
    if (l.kind === "del") {
      run.dels.push({ line: l.oldNo ?? 0, text: l.text, side: "old" });
      continue;
    }
    if (l.kind === "ins") {
      run.adds.push({ line: l.newNo ?? 0, text: l.text, side: "new" });
      continue;
    }
    // context
    flush();
    pushRow({
      key: `${l.oldNo ?? ""}:${l.newNo ?? ""}`,
      type: "context",
      left: l.oldNo == null ? undefined : { line: l.oldNo, text: l.text, side: "old" },
      right: l.newNo == null ? undefined : { line: l.newNo, text: l.text, side: "new" },
    });
    if (l.newNo != null) lastNew = Math.max(lastNew, l.newNo);
  }
  // An `upd-del` the kernel never paired is an ordinary deletion; emit it rather than dropping it.
  for (const d of updDelQueue.splice(0)) run.dels.push(d);
  flush();

  // Merge move + edit at the same position. The kernel reports a relocated-and-edited line in two
  // hunks: a `move` hunk (no segments, has connector) and an `update` hunk (has segments, no
  // connector). The dedup step kept the move row and dropped the edit row, losing the word-level
  // marks. Walk the rows and when a move row shares a position with an edit row, merge them into
  // one `move-edit` row that carries both the connector and the segments.
  const merged: SplitRow[] = [];
  const usedKeys = new Set<string>();
  for (const row of rows) {
    if (usedKeys.has(row.key)) continue;
    if (row.type === "move") {
      // Look for an edit row at the same position
      const editRow = rows.find(
        (r) => r.type === "edit" && !usedKeys.has(r.key) &&
          r.left?.line === row.left?.line && r.right?.line === row.right?.line,
      );
      if (editRow) {
        // Merge: keep the move's connector, take the edit's key (which the marks are keyed to).
        // IMPORTANT: use the edit row's left text, not the move row's. The kernel sometimes
        // puts the NEW text in the move hunk's left side (e.g., "lineTotal" instead of "amt"),
        // which makes both sides identical and hides the rename. The edit row has the correct
        // old text from the upd-del line.
        merged.push({
          ...row,
          key: editRow.key,
          type: "move-edit",
          connector: row.connector,
          left: editRow.left ?? row.left,
        });
        usedKeys.add(row.key);
        usedKeys.add(editRow.key);
        continue;
      }
    }
    merged.push(row);
    usedKeys.add(row.key);
  }

  // Post-hoc move detection: the kernel sometimes reports a relocated block as separate del + ins
  // rows instead of a move hunk. We scan for del + add pairs with identical text and merge them.
  // NOTE: we do NOT convert edit rows with identical text to moves — the kernel intentionally
  // paired those as edits (they were adjacent in the same hunk), and converting them would
  // over-detect moves (e.g., "}" appearing in many places).
  const textToAdd = new Map<string, number>();
  for (let i = 0; i < merged.length; i++) {
    const r = merged[i];
    if (r.type === "add" && r.right) {
      const t = r.right.text.trim();
      // Skip very short/generic text that would cause false matches (e.g., "}", "", "  ")
      if (t && t.length > 2 && !textToAdd.has(t)) textToAdd.set(t, i);
    }
  }
  const finalRows: SplitRow[] = [];
  const consumedAdd = new Set<number>();
  for (let i = 0; i < merged.length; i++) {
    const r = merged[i];
    if (r.type === "del" && r.left) {
      const t = r.left.text.trim();
      const addIdx = textToAdd.get(t);
      if (addIdx != null && !consumedAdd.has(addIdx)) {
        const addRow = merged[addIdx];
        const moveId = `pm-${r.left.line}-${addRow.right!.line}`;
        finalRows.push({
          key: `${r.left.line}:${addRow.right!.line}`,
          type: "move",
          left: r.left,
          right: addRow.right,
          connector: { id: moveId, end: "from" },
        });
        connectors.push({ id: moveId, kind: "moved", tone: "move" });
        consumedAdd.add(addIdx);
        continue;
      }
    }
    if (consumedAdd.has(i)) continue;
    finalRows.push(r);
  }

  // Pass 2.4: pair a deleted line with an addition elsewhere in the file when they clearly
  // reuse the same statement (same leading identifier, ≥50% shared tokens). The kernel emits
  // `max_val = numbers[0]` → `max_val = max(numbers)` in different hunks, so run pairing saw
  // only a delete and an unrelated add; the reader saw the rewrite as two disconnected facts.
  const reused = new Set<number>();
  for (let i = 0; i < finalRows.length; i++) {
    const del = finalRows[i];
    if (del.type !== "del" || !del.left) continue;
    const oldTokens = del.left.text.trim().match(/\S+/g) ?? [];
    if (!oldTokens.length) continue;
    const head = oldTokens[0];
    let best = -1, bestSim = 0;
    for (let j = 0; j < finalRows.length; j++) {
      if (reused.has(j)) continue;
      const add = finalRows[j];
      if (add.type !== "add" || !add.right) continue;
      const newTokens = add.right.text.trim().match(/\S+/g) ?? [];
      if (newTokens[0] !== head) continue;
      const sim = tokenSimilarity(del.left.text, add.right.text);
      if (sim > bestSim) { bestSim = sim; best = j; }
    }
    if (best >= 0 && bestSim >= 0.5) {
      const add = finalRows[best];
      finalRows[i] = { ...del, type: "edit", right: add.right, connector: add.connector };
      reused.add(best);
    }
  }
  for (let k = finalRows.length - 1; k >= 0; k--) if (reused.has(k)) finalRows.splice(k, 1);

  // Pass 2.5: reclassify kernel-reported moves that are actually inlines.
  // If a move row's text appears as an addition at a different position, the line was
  // duplicated (inlined from a deleted function into an existing one), not just relocated.
  const addTexts = new Map<string, number[]>(); // trimmed text → list of new-line positions
  for (const r of finalRows) {
    if ((r.type === "add" || r.type === "inlined" || r.type === "extracted") && r.right) {
      const t = r.right.text.trim();
      if (t && t.length > 2) {
        if (!addTexts.has(t)) addTexts.set(t, []);
        addTexts.get(t)!.push(r.right.line);
      }
    }
  }
  for (let i = 0; i < finalRows.length; i++) {
    const r = finalRows[i];
    if (r.type !== "move" || !r.left || !r.right) continue;
    const t = r.left.text.trim();
    if (t.length <= 2 || r.right?.line == null) continue;
    const addPositions = addTexts.get(t);
    if (addPositions && addPositions.some(pos => pos !== r.right!.line)) {
      // This moved line's text also appears as an addition elsewhere → it was inlined
      finalRows[i] = { ...r, type: "inlined" };
    }
  }

  // Pass 3: detect renamed identifiers. An edit row where the old and new text differ by exactly
  // one token, and that token looks like an identifier (starts with a letter/underscore), is a
  // rename. sem-jiff marks these as "change-renamed" with a distinct colour; we do the same.
  for (let i = 0; i < finalRows.length; i++) {
    const r = finalRows[i];
    if ((r.type !== "edit" && r.type !== "move-edit") || !r.left || !r.right) continue;
    const oldTokens = r.left.text.match(/\S+/g) ?? [];
    const newTokens = r.right.text.match(/\S+/g) ?? [];
    if (oldTokens.length !== newTokens.length) continue;
    const diffs: number[] = [];
    for (let j = 0; j < oldTokens.length; j++) {
      if (oldTokens[j] !== newTokens[j]) diffs.push(j);
    }
    if (diffs.length !== 1 || diffs[0] === 0) continue;
    // A change to the leading token is not a rename of the statement's subject — it means the
    // subject stayed (`max_val`) and only its expression changed (`numbers[0]` → `max(...)`).
    const oldTok = oldTokens[diffs[0]];
    const newTok = newTokens[diffs[0]];
    // Compare the identifier core, not just the first character (`count` → `count,` was a
    // false rename in the Python sample). Trailing call/declaration syntax (`()`, `=`) is
    // allowed; a trailing comma is punctuation, not part of a rename.
    // Both tokens must be a bare name (optionally a call or an assignment target). An
    // expression like `numbers[0]` → `max(numbers)` shares a head but is not a rename.
    const simpleName = (t: string) => /^[A-Za-z_$][\w$]*[=]?$/.test(t) || /^[A-Za-z_$][\w$]*\(\)$/.test(t);
    if (simpleName(oldTok) && simpleName(newTok) && oldTok !== newTok) {
      finalRows[i] = { ...r, type: "renamed" };
    }
  }

  // Pass 4: detect inlined functions. A deleted function header whose body statements reappear
  // inside an existing function is an inline, not a pile of unrelated edits. Match by source line
  // RANGE rather than consecutive `del` rows: a body line can be re-paired as an `edit`/`add` with
  // a new-side line, which used to stop the old scan and lose the inline when before/after swap.
  const leftByLine = new Map<number, SplitRow>();
  for (const r of finalRows) if (r.left && r.left.line != null) leftByLine.set(r.left.line, r);
  const bodyFingerprints: string[][] = [];
  for (const r of finalRows) {
    if (r.type !== "del" || !r.left?.text.match(/(?:export\s+)?function\s+\w+/)) continue;
    const startLine = r.left.line;
    if (startLine == null) continue;
    const body: string[] = [];
    for (let n = startLine + 1; n <= startLine + 40; n += 1) {
      const line = leftByLine.get(n);
      if (!line) continue;
      const text = line.left?.text.trim() ?? "";
      if (text === "}") break;
      if (text.length > 2) body.push(text);
    }
    if (body.length) bodyFingerprints.push(body);
  }
  const overlap = (a: string, b: string): number => {
    const ta = a.match(/\S+/g) ?? [];
    const tb = b.match(/\S+/g) ?? [];
    if (!ta.length || !tb.length) return 0;
    const setB = new Set(tb);
    return ta.filter((t) => setB.has(t)).length / Math.max(ta.length, tb.length);
  };
  // A body that reappears under a NEW function header is an extraction, not an inline. Pass 5
  // owns those; skip them here so the two operations do not steal each other's rows.
  const addedFuncLines = new Set<number>();
  for (const r of finalRows) {
    if (r.type !== "add" || !r.right) continue;
    if (/(?:export\s+)?function\s+\w+/.test(r.right.text)) addedFuncLines.add(r.right.line);
  }
  const underNewFunction = (line: number): boolean => {
    for (const h of addedFuncLines) if (line > h && line - h <= 12) return true;
    return false;
  };
  for (let i = 0; i < finalRows.length; i++) {
    const r = finalRows[i];
    if (!r.right || (r.type !== "add" && r.type !== "edit" && r.type !== "move")) continue;
    const target = r.right.text.trim();
    if (target.length <= 2 || underNewFunction(r.right.line)) continue;
    for (const body of bodyFingerprints) {
      if (body.some((line) => overlap(line, target) >= 0.7)) {
        finalRows[i] = { ...r, type: "inlined" };
        break;
      }
    }
  }

  // Deduplicate: if two rows share the same right-line number, keep the one with richer info
  // (prefer inlined/extracted over plain add/move, prefer rows with connectors).
  const seenRight = new Map<number, number>(); // rightLine → index in finalRows
  for (let i = finalRows.length - 1; i >= 0; i--) {
    const r = finalRows[i];
    if (r.right?.line == null) continue;
    const existing = seenRight.get(r.right.line);
    if (existing != null) {
      // Keep the row with higher priority type
      const priority = (t: string) => t === "inlined" || t === "extracted" ? 3 : t === "renamed" ? 2 : t === "move-edit" || t === "edit" ? 1 : 0;
      if (priority(r.type) >= priority(finalRows[existing].type)) {
        // A richer row (e.g. "inlined") can be right-only while the row it replaces carries
        // the old line. Borrow that left half so the source side still shows the change.
        if (!r.left && finalRows[existing].left) finalRows[i] = { ...r, left: finalRows[existing].left };
        finalRows.splice(existing, 1);
        // Removing a row shifts every stored index after it. The scan runs back-to-front,
        // so leaving stale indices makes a later `finalRows[existing]` undefined and the
        // priority read below throw on code/markdown cases with repeated right-line numbers.
        for (const [line, idx] of seenRight) if (idx > existing) seenRight.set(line, idx - 1);
        seenRight.set(r.right.line, i > existing ? i - 1 : i);
      } else {
        finalRows.splice(i, 1);
        for (const [line, idx] of seenRight) if (idx > i) seenRight.set(line, idx - 1);
      }
    } else {
      seenRight.set(r.right.line, i);
    }
  }

  // Re-sort by new-file position after all post-hoc passes.
  finalRows.sort((a, b) => {
    const aPos = a.right?.line ?? a.left?.line ?? Infinity;
    const bPos = b.right?.line ?? b.left?.line ?? Infinity;
    return aPos - bPos;
  });

  // Pass 5: detect extracted functions.
  // sem-jiff uses tree-sitter to track which function each statement belongs to. We approximate
  // by building old-file function ranges from ALL rows that have a left side (move, edit, del,
  // context), then checking if a new function's body contains rows whose old positions fall
  // inside a DIFFERENT function's range. If so, those statements were extracted.
  
  // Build old-file function ranges: scan for function headers in left-side text, track brace depth.
  interface FuncRange { name: string; oldStart: number; oldEnd: number; rowIndex: number }
  const funcRanges: FuncRange[] = [];
  for (let i = 0; i < finalRows.length; i++) {
    const r = finalRows[i];
    if (!r.left) continue;
    const m = r.left.text.match(/(?:export\s+)?function\s+(\w+)/);
    if (!m || r.left.line == null) continue;
    // Skip if we already have a function starting at this line
    if (funcRanges.some(fr => fr.oldStart === r.left!.line)) continue;
    let depth = 0;
    let endLine = r.left.line;
    let foundClose = false;
    for (let j = i; j < finalRows.length && !foundClose; j++) {
      const br = finalRows[j];
      if (!br.left) continue;
      for (const ch of br.left.text) {
        if (ch === "{") depth++;
        else if (ch === "}") { depth--; if (depth <= 0 && j > i) { foundClose = true; } }
      }
      if (br.left!.line != null) endLine = br.left!.line;
    }
    funcRanges.push({ name: m[1], oldStart: r.left.line, oldEnd: endLine, rowIndex: i });
  }
  
  // Deleted rows whose text was absorbed into an extracted row are removed once, after all
  // functions are processed — splicing mid-loop would invalidate the body indices.
  const consumedSources = new Set<number>();
  for (let i = 0; i < finalRows.length; i++) {
    const r = finalRows[i];
    if ((r.type === "add" || r.type === "inlined") && r.right) {
      const m = r.right.text.match(/(?:export\s+)?function\s+(\w+)/);
      if (!m) continue;
      // Scan the body using brace counting on the new-side text to find the function's extent.
      const bodyIndices: number[] = [];
      let braceDepth = 0;
      let foundOpen = false;
      for (let j = i; j < finalRows.length; j++) {
        const br = finalRows[j];
        if (!br.right) { if (foundOpen && braceDepth <= 0) break; continue; }
        const txt = br.right.text;
        let closesFunction = false;
        for (const ch of txt) {
          if (ch === "{") { braceDepth++; foundOpen = true; }
          else if (ch === "}") { braceDepth--; if (braceDepth === 0 && foundOpen) closesFunction = true; }
        }
        // The new function's own closing brace is not a statement extracted from the
        // old function; including it pairs it with an unrelated `}` and repaints that
        // source line as deleted.
        if (j > i && !closesFunction) bodyIndices.push(j);
        if (foundOpen && braceDepth <= 0 && j > i) break;
      }
      if (bodyIndices.length === 0) continue;
      
      // Check evidence for extraction:
      // (a) body lines match deleted text
      const delTexts = new Set(finalRows.filter(dr => dr.type === "del" && dr.left).map(dr => dr.left!.text.trim()));
      // Also include text from move rows whose old position is in a different function —
      // these are statements that were moved out of their original function.
      const movedFromOtherTexts = new Set<string>();
      for (const mr of finalRows) {
        if ((mr.type === "move" || mr.type === "move-edit") && mr.left?.line != null && mr.left.text.trim().length > 2) {
          const srcFunc = funcRanges.find(fr => mr.left!.line! >= fr.oldStart && mr.left!.line! <= fr.oldEnd);
          if (srcFunc && srcFunc.name !== m[1]) movedFromOtherTexts.add(mr.left.text.trim());
        }
      }
      const bodyTexts = bodyIndices.map(j => (finalRows[j].right?.text ?? "").trim());
      const textMatchCount = bodyTexts.filter(bt => bt && bt.length > 2 && (delTexts.has(bt) || movedFromOtherTexts.has(bt))).length;
      
      // (b) move/move-edit rows in the body came from inside a DIFFERENT function
      const moveFromOtherFunc = bodyIndices.filter(j => {
        const br = finalRows[j];
        if ((br.type !== "move" && br.type !== "move-edit" && br.type !== "inlined") || br.left?.line == null) return false;
        const oldLine = br.left.line;
        const sourceFunc = funcRanges.find(fr => oldLine >= fr.oldStart && oldLine <= fr.oldEnd);
        if (!sourceFunc) return false;
        return sourceFunc.name !== m[1];
      }).length;
      
      const totalEvidence = textMatchCount + moveFromOtherFunc;
      // DEBUG: log extraction attempt
// Threshold: at least 30% of body lines must show extraction evidence.
      // sem-jiff requires exact statement matching via tree-sitter; our heuristic is looser
      // because we're working with line-level data and brace counting.
      if (totalEvidence >= Math.max(1, bodyIndices.length * 0.3)) {
        // One band ties the new function to the statements it was extracted from, so both
        // columns show the same operation instead of an unrelated delete and add.
        const groupId = `ex-${m[1]}-${r.right!.line}`;
        connectors.push({ id: groupId, kind: "modified", tone: "edit" });
        finalRows[i] = { ...r, type: "extracted", connector: { id: groupId, end: "from" } };
        // Only look for sources inside the ONE old function that lost these statements.
        // Without that bound, generic lines like `}` or `return subtotal` pair with unrelated
        // functions and steal their rows (including a genuine multi-line move).
        let sourceFunc: (typeof funcRanges)[number] | undefined;
        let sourceHits = 0;
        for (const fr of funcRanges) {
          if (fr.name === m[1]) continue;
          const hits = bodyIndices.filter(j => {
            const br = finalRows[j];
            return br.right && finalRows.some(dr =>
              dr.left?.line != null && dr.left.line >= fr.oldStart && dr.left.line <= fr.oldEnd &&
              tokenSimilarity(dr.left.text, br.right!.text) >= 0.5);
          }).length;
          if (hits > sourceHits) { sourceHits = hits; sourceFunc = fr; }
        }
        const consumed = new Set<number>();
        const bodySet = new Set(bodyIndices);
        for (const j of bodyIndices) {
          const br = finalRows[j];
          if (!br.right || !br.right.text.trim()) continue;
          // Pair each new body line with the deleted statement it came from. The pairing is
          // token-based because an extracted body often renames its parameters (`invoice.items`
          // → `items`), so exact text would miss the source half.
          let best = -1, bestSim = 0;
          for (let k = 0; k < finalRows.length; k++) {
            if (consumed.has(k) || bodySet.has(k)) continue;
            const cand = finalRows[k];
            const t = cand.left?.text.trim() ?? "";
            if (!t || (cand.type !== "del" && cand.type !== "edit" && cand.type !== "extracted")) continue;
            const ln = cand.left!.line;
            if (ln == null || !sourceFunc || ln < sourceFunc.oldStart || ln > sourceFunc.oldEnd) continue;
            const sim = tokenSimilarity(cand.left!.text, br.right!.text);
            if (sim > bestSim) { bestSim = sim; best = k; }
          }
          if (best >= 0 && bestSim >= 0.5) {
            const src = finalRows[best];
            // If the source row also carried a new line (an edit), leave that line behind as a
            // plain addition so the new file still shows it.
            if (src.right) finalRows[best] = { ...src, left: undefined, type: "add", markFrom: src.left?.text };
            else consumedSources.add(best);
            consumed.add(best);
            finalRows[j] = { ...br, type: "extracted", left: src.left, connector: { id: groupId, end: "from" }, sameAsSource: true, replacedBy: src.right?.text };
          } else {
            // A row that already carries its original left half (identical text) is relocated
            // too, even though the pairing scan skips it as part of the body.
            const identicalSource = br.left != null && br.left.text.trim() === br.right.text.trim();
            finalRows[j] = { ...br, type: "extracted", connector: { id: groupId, end: "from" }, sameAsSource: identicalSource };
          }
        }
      }
    }
  }
  for (let k = finalRows.length - 1; k >= 0; k--) if (consumedSources.has(k)) finalRows.splice(k, 1);

  // Detect foldable move blocks: consecutive pure-move rows (not move-edit) where the text is
  // identical on both sides. These collapse into a single "Moved N lines" bar.
  const folds: MoveFold[] = [];
  let foldKeys: string[] = [];
  let foldOldStart = Infinity, foldOldEnd = -1, foldNewStart = Infinity, foldNewEnd = -1;
  const flushFold = () => {
    if (foldKeys.length >= 2) {
      folds.push({
        id: `fold-${foldKeys[0]}`,
        count: foldKeys.length,
        rowKeys: [...foldKeys],
        oldRange: { start: foldOldStart, end: foldOldEnd },
        newRange: { start: foldNewStart, end: foldNewEnd },
      });
    }
    foldKeys = [];
    foldOldStart = Infinity; foldOldEnd = -1;
    foldNewStart = Infinity; foldNewEnd = -1;
  };
  for (const r of finalRows) {
    // Blank lines carry no meaning as a move — the kernel emits them as part of a relocated
    // block, but folding them produces empty "Moved N lines" bars. Only real text folds.
    const text = r.left?.text.trim() ?? "";
    if (r.type === "move" && r.left && r.right && text.length > 0 && text === r.right.text.trim()) {
      foldKeys.push(r.key);
      foldOldStart = Math.min(foldOldStart, r.left.line);
      foldOldEnd = Math.max(foldOldEnd, r.left.line);
      foldNewStart = Math.min(foldNewStart, r.right.line);
      foldNewEnd = Math.max(foldNewEnd, r.right.line);
    } else {
      flushFold();
    }
  }
  flushFold();

  // An inlined statement lives on both sides of one row; give it a connector so the gutter
  // draws the band from its old position to the new one, the same way a move does.
  for (let i = 0; i < finalRows.length; i++) {
    const r = finalRows[i];
    if (r.type !== "inlined" || !r.left || !r.right) continue;
    const id = `inl-${r.left.line}-${r.right.line}`;
    finalRows[i] = { ...r, connector: { id, end: "from" } };
    if (!connectors.some((c) => c.id === id)) connectors.push({ id, kind: "moved", tone: "move" });
  }

  // ponytail: a fold-worthy block is the only genuine relocation. The kernel also emits a
  // single-line shift and a renumbered block as `move`; marking those adds ⇅ glyphs and
  // bands the baseline does not draw. Demote the rest to context (same text) or renamed
  // (one-token edit), and drop their now-unused connectors.
  const foldRowKeys = new Set<string>();
  for (const f of folds) for (const k of f.rowKeys) foldRowKeys.add(k);
  // A single-line relocation is still a move in the model (its connector carries the
  // origin); the view simply does not draw a fold bar for it. Only demote multi-line
  // blocks that failed the fold test — typically a renumbered block with blank lines.
  const moveRowsPerConnector = new Map<string, number>();
  for (const r of finalRows) {
    if (r.type === "move" && r.connector) {
      moveRowsPerConnector.set(r.connector.id, (moveRowsPerConnector.get(r.connector.id) ?? 0) + 1);
    }
  }
  for (let i = 0; i < finalRows.length; i++) {
    const r = finalRows[i];
    if (r.type !== "move" || foldRowKeys.has(r.key)) continue;
    if (r.connector && moveRowsPerConnector.get(r.connector.id) === 1) continue;
    finalRows[i] = {
      ...r,
      type: (r.left?.text ?? "") === (r.right?.text ?? "") ? "context" : "renamed",
      connector: undefined,
    };
  }
  const liveConnectors = new Set<string>();
  for (const r of finalRows) if (r.connector) liveConnectors.add(r.connector.id);
  for (let i = connectors.length - 1; i >= 0; i--) {
    if (!liveConnectors.has(connectors[i].id)) connectors.splice(i, 1);
  }

  return { rows: finalRows, connectors, folds };
}

/**
 * Where to draw a connector's band, as fractions of the gutter's height.
 *
 * A row's vertical position is its index over the row count; a multi-row block is the span from its
 * first row to its last. The gutter between the columns then draws a ribbon from the old span to
 * the new one — the shape Pierre renders, expressed as numbers so any surface can draw it.
 */
export interface ConnectorGeometry {
  id: string;
  kind: "moved" | "modified";
  /** The old side's span, in row fractions. */
  from: { start: number; end: number };
  /** The new side's span, in row fractions. */
  to: { start: number; end: number };
}

export function connectorGeometry(rows: SplitRow[], connectors: Connector[]): ConnectorGeometry[] {
  const total = rows.length || 1;
  const spans = new Map<string, { fromStart: number; fromEnd: number; toStart: number; toEnd: number }>();
  rows.forEach((row, i) => {
    if (!row.connector) return;
    const at = i / total;
    const end = (i + 1) / total;
    const cur = spans.get(row.connector.id) ?? { fromStart: Infinity, fromEnd: -1, toStart: Infinity, toEnd: -1 };
    // A row belongs to the side its connector points at; an `edit` row carries the old text on the
    // left and the new on the right, so it is both ends at once.
    if (row.left && (row.connector.end === "from" || row.type === "edit")) {
      cur.fromStart = Math.min(cur.fromStart, at);
      cur.fromEnd = Math.max(cur.fromEnd, end);
    }
    if (row.right && (row.connector.end === "from" || row.type === "edit" || row.type === "move")) {
      cur.toStart = Math.min(cur.toStart, at);
      cur.toEnd = Math.max(cur.toEnd, end);
    }
    if (row.type === "move") {
      cur.fromStart = Math.min(cur.fromStart, at);
      cur.fromEnd = Math.max(cur.fromEnd, end);
      cur.toStart = Math.min(cur.toStart, at);
      cur.toEnd = Math.max(cur.toEnd, end);
    }
    spans.set(row.connector.id, cur);
  });
  const out: ConnectorGeometry[] = [];
  for (const c of connectors) {
    const s = spans.get(c.id);
    if (!s) continue;
    const from = { start: s.fromStart === Infinity ? s.toStart : s.fromStart, end: s.fromEnd < 0 ? s.toEnd : s.fromEnd };
    const to = { start: s.toStart === Infinity ? s.fromStart : s.toStart, end: s.toEnd < 0 ? s.fromEnd : s.toEnd };
    if (from.start === Infinity || to.start === Infinity) continue;
    out.push({ id: c.id, kind: c.kind, from, to });
  }
  return out;
}

/**
 * Pierre's connector path, as an SVG path for a gutter `w` wide and a row height `h`.
 *
 * The shape is a closed ribbon: down the old side, across the middle twice (once per end), and back
 * up the new side. It is what makes a moved block legible at a glance — the alternative, two
 * purple rows with no link between them, leaves the reader to find the partner themselves.
 */
export function connectorPath(g: ConnectorGeometry, widths: number, rowHeight: number, rows: number): string {
  const mid = widths / 2;
  const y = (f: number) => Math.round(f * rows * rowHeight) + 0.5;
  const [fromTop, fromBottom, toTop, toBottom] = [y(g.from.start), y(g.from.end), y(g.to.start), y(g.to.end)];
  // A band between the two spans: out to the middle, down (or up) to the target, and back.
  return [
    `M 0 ${fromTop}`,
    `C ${mid} ${fromTop}, ${mid} ${toTop}, ${widths} ${toTop}`,
    `L ${widths} ${toBottom}`,
    `C ${mid} ${toBottom}, ${mid} ${fromBottom}, 0 ${fromBottom}`,
    "Z",
  ].join(" ");
}