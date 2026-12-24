/**
 * diffs.work on a GitHub commit page.
 *
 * Why this asks for nothing: a diff plugin that waits for a right-click is not a
 * plugin, it is a bookmarklet. The page already IS a diff — GitHub renders the
 * two sides as rows — so the only missing thing is the comparison the rest of
 * this project shows: a changed line's words highlighted where they differ, not
 * the whole line painted green.
 *
 * So this module reads what GitHub drew (it does not fetch anything, does not
 * leave the page, and does not open a tab), pairs each run of removed lines with
 * the run of added lines that replaced it, and marks the word-level differences
 * inside those rows. GitHub's own `+`/`-` background stays; what is added is the
 * precise span, which is what makes a one-word change in a long line readable.
 *
 * The selectors are the ones the live page actually uses (measured 2026-11-27):
 * `tr.diff-line-row`, `td.diff-line-number`, `td.diff-text-cell`, and the side is
 * spelled `left-side-diff-cell` / `right-side-diff-cell` on the text cell.
 */

/** Rows GitHub drew, in page order. */
interface GithubRow {
  readonly element: HTMLTableRowElement;
  readonly side: "old" | "new" | "context" | "hunk";
  readonly text: string;
}

const TEXT_CELL = "td.diff-text-cell";
const LEFT = "left-side-diff-cell";
const RIGHT = "right-side-diff-cell";

/**
 * Read one row's side and text.
 * @param row - the `tr` GitHub drew.
 * @returns the row, or null when it is not a line of the diff.
 */
function readRow(row: HTMLTableRowElement): GithubRow | null {
  const cell = row.querySelector<HTMLElement>(TEXT_CELL);
  if (cell === null) return null;
  const cls = cell.className;
  const raw = cell.textContent ?? "";
  // GitHub marks the SIDE with a class and the CHANGE with the line's first character. Measured on
  // a live commit page: an unchanged row and an added row carry the same classes
  // (`right-side-diff-cell left-side`); only the text distinguishes them, with `+` and `-` prefixes
  // that GitHub also draws as its own gutter. Classifying by class alone made every context row
  // look added and paired nothing correctly.
  const text = raw.startsWith("+") || raw.startsWith("-") ? raw.slice(1) : raw;
  if (!cls.includes(LEFT) && !cls.includes(RIGHT)) return { element: row, side: "hunk", text: raw.trim() };
  if (cls.includes(LEFT) && !cls.includes(RIGHT)) return { element: row, side: "old", text };
  if (raw.startsWith("+")) return { element: row, side: "new", text };
  if (raw.startsWith("-")) return { element: row, side: "old", text };
  return { element: row, side: "context", text };
}

/**
 * Every diff row on the page, in order.
 * @param doc - the document to read.
 * @returns the rows that are lines of the diff.
 */
function readRows(doc: Document): GithubRow[] {
  const out: GithubRow[] = [];
  for (const row of doc.querySelectorAll<HTMLTableRowElement>("tr.diff-line-row")) {
    const read = readRow(row);
    if (read !== null) out.push(read);
  }
  return out;
}

/** One run of removed lines and the added lines that replaced it. */
interface Pair {
  readonly removed: GithubRow[];
  readonly added: GithubRow[];
}

/**
 * Group the runs of a diff into before/after pairs.
 *
 * GitHub draws deletions and then insertions for one change, so a pair is a run
 * of `old` followed by a run of `new`. Pairing them by index is what lets a
 * one-line replacement be compared as a word edit instead of as two unrelated
 * lines.
 * @param rows - the diff rows, in page order.
 * @returns the paired runs; unpaired rows are dropped (there is nothing to compare).
 */
function pairRuns(rows: GithubRow[]): Pair[] {
  const pairs: Pair[] = [];
  let removed: GithubRow[] = [];
  let added: GithubRow[] = [];
  const flush = (): void => {
    if (removed.length > 0 && added.length > 0) {
      const width = Math.min(removed.length, added.length);
      for (let i = 0; i < width; i += 1) pairs.push({ removed: [removed[i]], added: [added[i]] });
    }
    removed = [];
    added = [];
  };
  for (const row of rows) {
    if (row.side === "old") {
      if (added.length > 0) flush();
      removed.push(row);
      continue;
    }
    if (row.side === "new") {
      added.push(row);
      continue;
    }
    flush();
  }
  flush();
  return pairs;
}

/** Marker attribute, so a second pass over the same page changes nothing. */
const MARK = "data-diffs-work-spans";

/**
 * Replace a cell's text with spans that mark the differences.
 * @param cell - the text cell to rewrite.
 * @param segments - word segments from the comparison.
 */
function paint(cell: HTMLElement, segments: Array<{ text: string; changed: boolean }>): void {
  const fragment = document.createDocumentFragment();
  for (const segment of segments) {
    if (segment.text === "") continue;
    if (!segment.changed) {
      fragment.appendChild(document.createTextNode(segment.text));
      continue;
    }
    const mark = document.createElement("span");
    mark.className = "diffs-work-word";
    mark.textContent = segment.text;
    fragment.appendChild(mark);
  }
  cell.textContent = "";
  cell.appendChild(fragment);
  cell.setAttribute(MARK, "1");
}

/** Unified GitHub rows carry old+new line numbers; the single column shows one. */
function collapseLineNumbers(cell: HTMLElement): void {
  const row = cell.closest?.("tr");
  const numbers = [...(row?.querySelectorAll("td.diff-line-number") ?? [])];
  const keep = numbers[numbers.length - 1];
  for (const n of numbers.slice(0, -1)) {
    // Keep the origin label: move it into the one number cell that remains visible.
    const tag = n.querySelector(".diffs-work-move");
    if (tag && keep) keep.appendChild(tag);
    (n as HTMLElement).style.display = "none";
  }
}

/** Marker for a cell rewritten as one inline old→new edit. */
const INLINE_MARK = "data-diffs-work-inline";

/**
 * Character-level LCS over one line. Word-level diff treats `buf` → `buffer` as two unrelated
 * words and prints the new word at the END of the line (`…})buffer`). Characters keep the
 * insertion in place: `buf` stays and only `fer` is tinted.
 */
function inlineChars(before: string, after: string): Array<{ text: string; op: "same" | "del" | "ins" }> {
  const a = Array.from(before), b = Array.from(after);
  const n = a.length, m = b.length;
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const parts: Array<{ text: string; op: "same" | "del" | "ins" }> = [];
  const push = (op: "same" | "del" | "ins", ch: string) => {
    const last = parts[parts.length - 1];
    if (last && last.op === op) last.text += ch;
    else parts.push({ text: ch, op });
  };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { push("same", a[i]); i += 1; j += 1; continue; }
    // A changed number is one value, not two unrelated digits: `10` → `20` is a whole-token
    // replacement, not `1` deleted and `0` kept. Prefix-shared words still refine per character,
    // so `buf` → `buffer` keeps `buf` and inserts only `fer` in place.
    if (/[0-9]/.test(a[i]) && /[0-9]/.test(b[j])) {
      let oa = "", ob = "";
      while (i < n && /[0-9]/.test(a[i])) oa += a[i++];
      while (j < m && /[0-9]/.test(b[j])) ob += b[j++];
      push("del", oa); push("ins", ob);
      continue;
    }
    if (dp[i + 1][j] >= dp[i][j + 1]) push("del", a[i++]);
    else push("ins", b[j++]);
  }
  while (i < n) push("del", a[i++]);
  while (j < m) push("ins", b[j++]);
  return parts;
}

/**
 * Mark an inline edit WITHOUT flattening the cell. GitHub renders code as
 * `<code><div class="diff-text-inner"><span class="pl-k">…` — the syntax colours and the
 * monospace font live in those nodes. Replacing `textContent` destroys them; instead split only
 * the text nodes and wrap the changed characters, leaving every syntax span intact.
 */
function paintInline(cell: HTMLElement, before: string, after: string, note: string): void {
  if (cell.hasAttribute(INLINE_MARK)) return;
  const inner = cell.querySelector(".diff-text-inner") ?? cell;
  const parts = inlineChars(before, after);
  const ins = new Set<number>();
  const dels = new Map<number, string>();
  let pos = 0;
  for (const part of parts) {
    if (part.op === "same") pos += part.text.length;
    else if (part.op === "ins") {
      for (let k = 0; k < part.text.length; k += 1) ins.add(pos++);
    } else {
      dels.set(pos, (dels.get(pos) ?? "") + part.text);
    }
  }
  const walker = document.createTreeWalker(inner, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  const totalLen = nodes.reduce((sum, n) => sum + n.data.length, 0);
  let offset = 0;
  let tailAppended = false;
  for (const node of nodes) {
    const len = node.data.length;
    const frag = document.createDocumentFragment();
    let run = "";
    let runOp: "same" | "ins" = "same";
    const flush = () => {
      if (!run) return;
      if (runOp === "ins") {
        const mark = document.createElement("span");
        mark.className = "diffs-work-ins";
        mark.textContent = run;
        frag.appendChild(mark);
      } else frag.appendChild(document.createTextNode(run));
      run = "";
    };
    for (let k = 0; k < len; k += 1) {
      const at = offset + k;
      const deleted = dels.get(at);
      if (deleted) {
        flush();
        const mark = document.createElement("span");
        mark.className = "diffs-work-del";
        mark.textContent = deleted;
        frag.appendChild(mark);
      }
      const op = ins.has(at) ? "ins" : "same";
      if (op !== runOp) { flush(); runOp = op; }
      run += node.data[k];
    }
    flush();
    // A deletion at the very end of the line has no character to attach to inside this text
    // node; append it after the last one. Without this, trailing deletions silently vanish.
    const tail = dels.get(offset + len);
    if (tail && !tailAppended && offset + len === totalLen) {
      tailAppended = true;
      const mark = document.createElement("span");
      mark.className = "diffs-work-del";
      mark.textContent = tail;
      frag.appendChild(mark);
    }
    node.parentNode?.replaceChild(frag, node);
    offset += len;
  }
  if (note) {
    const tag = document.createElement("span");
    tag.className = "diffs-work-note";
    tag.textContent = note;
    inner.appendChild(tag);
  }
  collapseLineNumbers(cell);
  cell.setAttribute(INLINE_MARK, "1");
}

/** Site's annotation rule: name only an operation the two lines actually support. */
function noteFor(before: string, after: string): string {
  if (before.trim() === after.trim()) return "moved";
  const decl = (t: string) => t.match(/(?:function|def|fn|func)\s+([A-Za-z_$][\w$]*)/)?.[1] ?? null;
  const oldName = decl(before), newName = decl(after);
  if (oldName && newName && oldName !== newName) return "renamed";
  if (!oldName && newName) return "extracted";
  if (oldName && !newName) return "inlined";
  const norm = (t: string) => t.replace(/[\s;,'"`(){}|<>=]/g, "");
  if (norm(before) === norm(after)) return "reformatted";
  const ta = before.match(/\S+/g) ?? [], tb = after.match(/\S+/g) ?? [];
  if (ta.length === tb.length) {
    const diff = ta.map((t, i) => (t === tb[i] ? null : [t, tb[i]] as const)).filter(Boolean);
    if (diff.length === 1) {
      const [a, b] = diff[0]!;
      if (/^[A-Za-z_$][\w$]*$/.test(a) && /^[A-Za-z_$][\w$]*$/.test(b)) return "renamed";
    }
  }
  return "";
}

/**
 * Annotate every changed pair on the page.
 *
 * Safe to call repeatedly: a cell that already carries the marker is left alone,
 * so a re-render by GitHub's own React tree does not stack spans.
 * @param doc - the document to annotate.
 * @returns how many line pairs were annotated.
 */
export function annotateGithubDiff(doc: Document): number {
  const rows = readRows(doc);
  // Moves first: a relocated pair must not then be word-diffed as if it were a rewrite, or the
  // page would say both "this moved" and "this line changed everywhere", contradicting itself.
  const { movedOld, movedNew } = detectMoves(rows);
  const originOf = new Map<string, number>();
  for (const [el, text] of movedOld) {
    const row = rows.find((r) => r.element === el);
    const n = row ? lineNumber(row) : null;
    if (n !== null) originOf.set(text, n);
  }
  // A move is one operation, so keep only its new row — the same single-column shape the
  // terminal and the website show. The old row is the source, named in the note, not a second row.
  const consumedOld = new Set<HTMLElement>();
  for (const [el, text] of movedNew) {
    for (const [oldEl, oldText] of movedOld) {
      if (oldText === text && !consumedOld.has(oldEl)) {
        consumedOld.add(oldEl);
        oldEl.remove?.();
        break;
      }
    }
    const row = rows.find((r) => r.element === el);
    if (row) paintMove(row, originOf.get(text) ?? null);
  }
  const movedElements = new Set<HTMLElement>([...movedOld.keys(), ...movedNew.keys()]);
  let annotated = 0;
  for (const pair of pairRuns(rows)) {
    // A pure relocation is one row; but when the paired text actually changed, the inline edit
    // is the primary operation and a move flag on neighbouring identical lines must not hide it.
    const sameText = pair.removed[0]?.text.trim() === pair.added[0]?.text.trim();
    if (sameText && (movedElements.has(pair.removed[0]?.element) || movedElements.has(pair.added[0]?.element))) continue;
    const before = pair.removed[0]?.element.querySelector<HTMLElement>(TEXT_CELL);
    const after = pair.added[0]?.element.querySelector<HTMLElement>(TEXT_CELL);
    if (!before || !after) continue;
    if (after.hasAttribute(INLINE_MARK)) continue;
    // Single-column parity: one row, unchanged text once, deleted characters struck, inserted
    // characters tinted. GitHub's separate −/+ rows stay in the DOM but the removed one is hidden
    // so the reader sees the same inline edit as the site instead of two unrelated lines.

    try {
      paintInline(after, pair.removed[0].text, pair.added[0].text, noteFor(pair.removed[0].text, pair.added[0].text));
    } catch (e) {
      // A row GitHub renders in an unexpected shape must not hide every other row.
      console.warn("diffs.work: skipped one inline row", e);
    }
    // Remove the old half outright: GitHub's own `display: table-row` beats an inline style on
    // some pages, which left both rows painted and defeated the single-row edit.
    pair.removed[0].element.remove?.();
    annotated += 1;
  }
  return annotated;
}

/**
 * Find blocks that only MOVED: text that disappeared from one place and reappeared unchanged
 * somewhere else in the same file.
 *
 * GitHub cannot show this — its unit is the line, and a relocated line is indistinguishable from a
 * deleted one plus an added one. A reviewer reading a refactor therefore sees 40 lines of churn
 * where the file really has one move. Pairing an unpaired removal with an identical insertion
 * (same trimmed text, and not already used) recovers the fact and lets the page say `移自 12–18`
 * instead of painting both blocks as changes.
 *
 * A pair is only claimed when the text is identical after trimming; near-identical lines are left
 * alone, because labelling a genuine rewrite as a move would be worse than saying nothing.
 */
export function detectMoves(rows: GithubRow[]): {
  movedOld: Map<HTMLElement, string>;
  movedNew: Map<HTMLElement, string>;
} {
  const removed = rows.filter((r) => r.side === "old");
  const added = rows.filter((r) => r.side === "new");
  const usedNew = new Set<GithubRow>();
  const movedOld = new Map<HTMLElement, string>();
  const movedNew = new Map<HTMLElement, string>();
  for (const old of removed) {
    const key = old.text.trim();
    if (!key) continue;
    const match = added.find((n) => !usedNew.has(n) && n.text.trim() === key);
    if (!match) continue;
    usedNew.add(match);
    movedOld.set(old.element, key);
    movedNew.set(match.element, key);
  }
  return { movedOld, movedNew };
}

/** The old-side line number of a row, read from GitHub's own line-number cell. */
function lineNumber(row: GithubRow): number | null {
  const cell = row.element.querySelector<HTMLElement>("td.diff-line-number");
  const n = Number((cell?.textContent ?? "").trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

/**
 * Paint the move annotation onto each relocated row.
 *
 * The violet tint plus `移自 N` in the row's number gutter is the same two facts the website's
 * one-column view uses: which rows moved, and where each came from. Nothing here needs a stylesheet
 * beyond the one below, and nothing is inserted into the page's own layout — the label goes inside
 * the existing number cell.
 */
function paintMove(row: GithubRow, fromLine: number | null): void {
  const tr = row.element;
  if (tr.hasAttribute("data-diffs-work-move")) return;
  tr.setAttribute("data-diffs-work-move", "1");
  const cell = tr.querySelector<HTMLElement>("td.diff-line-number");
  if (cell) collapseLineNumbers(cell);
  if (cell && fromLine !== null) {
    const tag = document.createElement("span");
    tag.className = "diffs-work-move";
    tag.textContent = `moved ← ${fromLine}`;
    cell.appendChild(tag);
  }
}

/** Stylesheet for the marks; kept here so the page needs nothing loaded. */
export const GITHUB_STYLES = `
.diffs-work-word{background:rgba(255,129,130,.35);border-radius:2px;outline:1px solid rgba(255,129,130,.5)}
.diff-line-row .diffs-work-word{position:relative}
.diffs-work-body{font:inherit;white-space:inherit;letter-spacing:inherit}
.diffs-work-del{background:rgba(255,46,63,.25);border-radius:2px;text-decoration:line-through;text-decoration-color:rgba(255,46,63,.7);font:inherit;white-space:inherit}
.diffs-work-ins{background:rgba(7,196,128,.25);border-radius:2px;font:inherit;white-space:inherit}
.diffs-work-note{margin-left:10px;color:#6a737d;font:11px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;white-space:nowrap;vertical-align:baseline}
tr[data-diffs-work-move]{background:rgba(167,139,250,.10)!important}
tr[data-diffs-work-move] .diffs-work-move{margin-left:8px;color:#8b949e;font:11px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;white-space:nowrap}
`;

/**
 * Is this a page whose diff should be annotated?
 * @param url - the page URL.
 * @returns true for a GitHub commit / compare / pull-request files page.
 */
export function isGithubDiffPage(url: string): boolean {
  try {
    const parsed = new URL(url);
    if (parsed.hostname !== "github.com") return false;
    return /\/(commit|compare|pull)\//.test(parsed.pathname)
      || /\/(files|changes)$/.test(parsed.pathname);
  } catch {
    return false;
  }
}