/**
 * Draw the comparison on the page the person is already looking at.
 *
 * The extension used to answer "compare these two selections" by opening a tab — the local viewer
 * or the hosted site — which is a link with extra steps, not a plugin. The complaint was exact:
 * "不然怎么能叫插件呢". This renders into the current page instead, in a panel that can be
 * dismissed, so reading a diff does not cost a navigation or a lost scroll position.
 *
 * ## Why this was rewritten
 *
 * The first version was "deliberately plain": a bare line list with a `+`/`-` column. Measured
 * against the surface it is supposed to match — the DSH plugin's card, which reuses the site's own
 * `RichHunkView` — the gap was the whole product: no syntax colour, no word-level marks inside a
 * changed line, no way to jump between changes, no side-by-side, and no change list. The same
 * panel now carries all of it:
 *
 * - three token kinds (comments, strings, keywords) from the same language table as the site;
 * - the word-level diff marks only the characters that moved;
 * - the two-column mode pairs a deletion with the addition that replaced it, line by line — the
 *   alignment `dsh-diff-approval`'s `computeSideBySideDiff` performs;
 * - change blocks are navigable (`n` / `p`), and the list beside them walks the same blocks.
 *
 * A content script still cannot import React (it would inject React into every page), so this is
 * plain DOM — but it is plain DOM wearing the same clothes.
 */
import { highlightPanelLine, PANEL_TOKEN_COLOUR, type HighlightToken } from "./highlight";

export interface PanelDiff {
  oldText: string;
  newText: string;
  label?: string;
  /** a file name, used for the language of the highlighting */
  filename?: string;
  /** where the full views live, opened only if asked */
  localUrl?: string;
}

type Op = "same" | "add" | "del";

export interface Row {
  op: Op;
  text: string;
  oldNo: number | null;
  newNo: number | null;
  /** word-level segments for a changed line */
  segs?: Array<{ op: "same" | "ins" | "del"; text: string }>;
}

/** A run of changed lines: one navigation step, one entry in the change list. */
export interface Block {
  /** first and last row index of the block in `rows` */
  start: number;
  end: number;
  added: number;
  removed: number;
  /** the first non-empty line of the block, for the list */
  sample: string;
}

const MAX_ROWS = 2000;

/** Line diff by longest common subsequence; the inputs here are selections, so they are small. */
export function lineDiff(oldText: string, newText: string): Row[] {
  const a = oldText.split("\n");
  const b = newText.split("\n");
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) {
    for (let j = m - 1; j >= 0; j -= 1) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const rows: Row[] = [];
  let i = 0;
  let j = 0;
  while (i < n || j < m) {
    if (i < n && j < m && a[i] === b[j]) {
      rows.push({ op: "same", text: a[i], oldNo: i + 1, newNo: j + 1 });
      i += 1;
      j += 1;
    } else if (i < n && (j >= m || dp[i][j + 1] <= dp[i + 1][j])) {
      // Prefer the deletion first. A replaced line is a deletion followed by its addition; the
      // other tie-break emitted the addition first, which left `splitRows` with the pair reversed —
      // an added line and the deleted line it came from sat on separate rows, in the wrong order.
      rows.push({ op: "del", text: a[i], oldNo: i + 1, newNo: null });
      i += 1;
    } else {
      rows.push({ op: "add", text: b[j], oldNo: null, newNo: j + 1 });
      j += 1;
    }
  }
  return rows;
}

/**
 * Word-level diff of one replaced line, so a one-word edit does not repaint the whole line.
 *
 * Whole words for Latin text, single characters for CJK — the split `dsh-diff-approval` uses. A
 * changed run is emitted as del-then-ins inside the same line, which is what makes a revised
 * number read as the digits that moved.
 */
export function inlineSegments(before: string, after: string): Array<{ op: "same" | "ins" | "del"; text: string }> {
  const tok = (s: string): string[] => {
    const out: string[] = [];
    // Identifiers split at camelCase and underscore boundaries, so a rename marks `load` → `fetch`
    // and keeps `User` in place rather than repainting the whole name — the word-level behaviour
    // the DSH panel has. CJK has no word boundaries by whitespace, so each character is a token.
    const re = /[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]|[A-Z]+(?![a-z])|[A-Z][a-z]+|[a-z]+|[0-9]+|_+|\s+|[^\s]/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(s))) out.push(m[0]);
    return out;
  };
  const A = tok(before);
  const B = tok(after);
  // LCS over tokens; a line is small, so the quadratic table is fine
  const n = A.length;
  const m = B.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1) dp[i][j] = A[i] === B[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const segs: Array<{ op: "same" | "ins" | "del"; text: string }> = [];
  const push = (op: "same" | "ins" | "del", text: string) => {
    const last = segs[segs.length - 1];
    if (last && last.op === op) last.text += text;
    else segs.push({ op, text });
  };
  let i = 0;
  let j = 0;
  // the deletions of a run are gathered before its insertions, so a line reads "old → new"
  const d: string[] = [];
  const ins: string[] = [];
  const flush = () => {
    if (d.length) push("del", d.join(""));
    if (ins.length) push("ins", ins.join(""));
    d.length = 0;
    ins.length = 0;
  };
  while (i < n || j < m) {
    if (i < n && j < m && A[i] === B[j]) {
      flush();
      push("same", A[i]);
      i += 1;
      j += 1;
    } else if (j < m && (i >= n || dp[i][j + 1] >= dp[i + 1][j])) {
      ins.push(B[j]);
      j += 1;
    } else if (i < n) {
      d.push(A[i]);
      i += 1;
    }
  }
  flush();
  return segs;
}

/** The changed runs of a row list: what `Ctrl+↑/↓`, `n` / `p` and the change list walk. */
export function changeBlocks(rows: Row[]): Block[] {
  const blocks: Block[] = [];
  let cur: Block | null = null;
  for (let i = 0; i < rows.length; i += 1) {
    const r = rows[i];
    if (r.op === "same") {
      if (cur) {
        blocks.push(cur);
        cur = null;
      }
      continue;
    }
    if (!cur) cur = { start: i, end: i, added: 0, removed: 0, sample: "" };
    cur.end = i;
    if (r.op === "add") cur.added += 1;
    else cur.removed += 1;
    if (!cur.sample && r.text.trim()) cur.sample = r.text.trim();
  }
  if (cur) blocks.push(cur);
  return blocks;
}

/**
 * Pair a deletion run with the addition run that follows it, line by line.
 *
 * This is the alignment the DSH panel uses: down the two columns neither side's line numbers ever
 * go backwards, so a reader's eye can travel across a row. Rows are returned in visible order with
 * a `left` / `right` side each; a lone row leaves the other side empty.
 */
export interface SplitRow {
  kind: Op | "modify";
  left?: Row;
  right?: Row;
}

export function splitRows(rows: Row[]): SplitRow[] {
  const out: SplitRow[] = [];
  let i = 0;
  while (i < rows.length) {
    const r = rows[i];
    if (r.op === "same") {
      out.push({ kind: "same", left: r, right: r });
      i += 1;
      continue;
    }
    // collect the deletion run and the addition run that follows
    const dels: Row[] = [];
    const adds: Row[] = [];
    while (i < rows.length && rows[i].op === "del") dels.push(rows[i++]);
    while (i < rows.length && rows[i].op === "add") adds.push(rows[i++]);
    const n = Math.max(dels.length, adds.length);
    for (let k = 0; k < n; k += 1) {
      const l = dels[k];
      const rr = adds[k];
      out.push({ kind: l && rr ? "modify" : l ? "del" : "add", left: l, right: rr });
    }
  }
  return out;
}

const HOST_ID = "diffs-work-inline";

/* A language table used to live here; the tokenizer now reads `@diffs/core-code` directly,
 * so there is one table and a keyword cannot be a keyword in one place and not the other. */

function styles(): string {
  // Every rule is scoped to the host element and every value is explicit: the panel takes over an
  // arbitrary page, and inheriting its font or colours is how a diff becomes unreadable.
  return `
#${HOST_ID}{position:fixed;right:16px;bottom:16px;z-index:2147483646;width:min(980px,calc(100vw - 32px));
  max-height:min(78vh,760px);display:flex;flex-direction:column;font:12.5px/1.55 ui-monospace,SFMono-Regular,Menlo,monospace;
  color:#e6edf3;background:#0d1117;border:1px solid #30363d;border-radius:10px;box-shadow:0 12px 40px rgba(0,0,0,.45);overflow:hidden}
#${HOST_ID} .hd{display:flex;align-items:center;gap:8px;padding:8px 12px;border-bottom:1px solid #30363d;background:#161b22}
#${HOST_ID} .ttl{font-weight:500;font-size:12.5px;flex:1;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#${HOST_ID} .stat{font-size:11.5px;color:#8b949e}
#${HOST_ID} .add{color:#3fb950}#${HOST_ID} .del{color:#f85149}
#${HOST_ID} button{font:inherit;color:#c9d1d9;background:#21262d;border:1px solid #30363d;border-radius:6px;padding:2px 8px;cursor:pointer}
#${HOST_ID} button:hover{background:#30363d}
#${HOST_ID} button.on{background:#30363d;color:#fff}
#${HOST_ID} .wrap{display:flex;min-height:0;flex:1}
#${HOST_ID} .bd{overflow:auto;padding:4px 0;min-width:0;flex:1}
#${HOST_ID} .side{display:flex;min-height:0;flex:1}
#${HOST_ID} .col{min-width:0;flex:1;overflow:auto}
#${HOST_ID} .col+.col{border-left:1px solid #21262d}
#${HOST_ID} .r{display:flex;white-space:pre;padding:0 8px}
#${HOST_ID} .r.flash{outline:1px solid #58a6ff;outline-offset:-1px}
#${HOST_ID} .n{width:32px;flex:none;text-align:right;padding-right:8px;color:#6e7681;user-select:none}
#${HOST_ID} .s{width:12px;flex:none;color:#6e7681}
#${HOST_ID} .t{flex:1;overflow-wrap:anywhere;white-space:pre-wrap}
#${HOST_ID} .r.a{background:rgba(63,185,80,.12)}
#${HOST_ID} .r.d{background:rgba(248,81,73,.12)}
#${HOST_ID} .r.m{background:rgba(210,153,34,.10)}
#${HOST_ID} .w-ins{background:rgba(63,185,80,.30);border-radius:2px}
#${HOST_ID} .w-del{background:rgba(248,81,73,.30);border-radius:2px;text-decoration:line-through}
#${HOST_ID} .lst{width:220px;flex:none;border-left:1px solid #30363d;overflow:auto;background:#0f141a}
#${HOST_ID} .lst .li{display:block;width:100%;text-align:left;background:none;border:0;border-bottom:1px solid #1b2129;border-radius:0;padding:5px 8px;font-size:11.5px;color:#8b949e}
#${HOST_ID} .lst .li:hover{background:#161b22}
#${HOST_ID} .lst .li.on{background:#1c2430;color:#e6edf3}
#${HOST_ID} .lst .li b{color:#c9d1d9;font-weight:500;display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
#${HOST_ID} .ft{display:flex;align-items:center;gap:8px;padding:6px 12px;border-top:1px solid #30363d;background:#161b22;font-size:11.5px;color:#8b949e}
#${HOST_ID} .ft a{color:#58a6ff;text-decoration:none}
.host{all:initial}
@media (max-width:720px){#${HOST_ID} .lst{display:none}#${HOST_ID} .col+.col{border-left:1px solid #30363d}}
`;
}

/** An empty row that holds the line height on the side with no line. */
function filler(doc: Document): HTMLElement {
  const el = doc.createElement("div");
  el.className = "r";
  el.textContent = " ";
  return el;
}

/** One rendered line: number, sign, and the highlighted text with its word marks. */
function renderLine(doc: Document, row: Row, file: string, keyPrefix: string): HTMLElement {
  const el = doc.createElement("div");
  el.className = "r" + (row.op === "add" ? " a" : row.op === "del" ? " d" : "");
  el.dataset.key = keyPrefix;
  const no = doc.createElement("span");
  no.className = "n";
  no.textContent = row.op === "add" ? String(row.newNo ?? "") : String(row.oldNo ?? "");
  const sign = doc.createElement("span");
  sign.className = "s";
  sign.textContent = row.op === "add" ? "+" : row.op === "del" ? "-" : " ";
  const text = doc.createElement("span");
  text.className = "t";
  // With word marks the characters are already split, so highlighting the whole line would have to
  // re-tokenize across segments; each segment is coloured on its own instead.
  if (row.segs && row.op !== "same") {
    for (const s of row.segs) {
      const span = doc.createElement("span");
      span.className = s.op === "ins" ? "w-ins" : s.op === "del" ? "w-del" : "";
      appendHighlighted(doc, span, s.text, file);
      text.append(span);
    }
  } else {
    appendHighlighted(doc, text, row.text || " ", file);
  }
  el.append(no, sign, text);
  return el;
}

/** Colour one run of source with the panel's tokenizer, appending spans to `host`. */
function appendHighlighted(doc: Document, host: HTMLElement, source: string, file: string): void {
  let tokens: HighlightToken[] = [];
  try {
    // The same three kinds, from the same language table, on both surfaces; only the palette
    // differs, because this panel is dark.
    tokens = highlightPanelLine(source, file);
  } catch {
    tokens = [];
  }
  if (!tokens.length) {
    host.textContent = source;
    return;
  }
  for (const t of tokens) {
    if (!t.kind) {
      host.append(doc.createTextNode(t.text));
      continue;
    }
    const span = doc.createElement("span");
    const colour = PANEL_TOKEN_COLOUR[t.kind];
    if (colour) {
      span.style.color = colour.colour;
      if (colour.italic) span.style.fontStyle = "italic";
    }
    span.textContent = t.text;
    host.append(span);
  }
}

/** Render the panel into `doc`, replacing any previous one. Returns a disposer. */
export function showPanel(diff: PanelDiff, doc: Document = document): () => void {
  doc.getElementById(HOST_ID)?.remove();
  const rows = lineDiff(diff.oldText, diff.newText);
  // A replaced line and the line that replaced it are one edit: give the deleted line the word
  // marks of its partner so both columns show which characters moved.
  for (const r of rows) if (r.op === "del") r.segs = undefined;
  const blocks = changeBlocks(rows);
  for (const b of blocks) {
    const dels = rows.slice(b.start, b.end + 1).filter((r) => r.op === "del");
    const adds = rows.slice(b.start, b.end + 1).filter((r) => r.op === "add");
    const n = Math.min(dels.length, adds.length);
    for (let k = 0; k < n; k += 1) {
      const segs = inlineSegments(dels[k].text, adds[k].text);
      dels[k].segs = segs.filter((s) => s.op !== "ins");
      adds[k].segs = segs.filter((s) => s.op !== "del");
    }
  }
  const added = rows.filter((r) => r.op === "add").length;
  const removed = rows.filter((r) => r.op === "del").length;
  const file = diff.filename || diff.label || "file.txt";

  const host = doc.createElement("div");
  host.id = HOST_ID;
  host.className = "host";
  host.setAttribute("role", "dialog");
  host.setAttribute("aria-label", "diffs.work");

  const style = doc.createElement("style");
  style.textContent = styles();

  const head = doc.createElement("div");
  head.className = "hd";
  const title = doc.createElement("span");
  title.className = "ttl";
  title.textContent = diff.label || "对比";
  const counts = doc.createElement("span");
  counts.className = "stat";
  counts.innerHTML = `<span class="add">+${added}</span> <span class="del">-${removed}</span> · ${blocks.length} 处改动`;
  const prev = doc.createElement("button");
  prev.textContent = "上一处";
  prev.title = "上一处改动 (p)";
  const next = doc.createElement("button");
  next.textContent = "下一处";
  next.title = "下一处改动 (n)";
  const splitBtn = doc.createElement("button");
  splitBtn.textContent = "左右并排";
  splitBtn.title = "切换单栏 / 双栏";
  const close = doc.createElement("button");
  close.textContent = "关闭";
  close.onclick = () => host.remove();
  head.append(title, counts, prev, next, splitBtn, close);

  const wrap = doc.createElement("div");
  wrap.className = "wrap";
  const body = doc.createElement("div");
  body.className = "bd";
  const list = doc.createElement("div");
  list.className = "lst";
  wrap.append(body, list);

  let split = false;
  let active = -1;

  const flash = (el: HTMLElement | null) => {
    el?.scrollIntoView({ block: "center" });
    if (!el) return;
    el.classList.add("flash");
    setTimeout(() => el.classList.remove("flash"), 900);
  };

  const renderBody = () => {
    body.textContent = "";
    const shown = rows.slice(0, MAX_ROWS);
    if (!split) {
      for (let i = 0; i < shown.length; i += 1) body.append(renderLine(doc, shown[i], file, `r${i}`));
      return;
    }
    // two columns, aligned: the deleted line and the line that replaced it share a row
    const pairs = splitRows(shown);
    const left = doc.createElement("div");
    left.className = "col";
    const right = doc.createElement("div");
    right.className = "col";
    for (const p of pairs) {
      // A row with no line on one side keeps the row height, so the two columns stay level: that
      // alignment is the whole point of the mode, and a skipped filler row breaks it.
      left.append(p.left ? renderLine(doc, p.left, file, `l${p.left.oldNo ?? ""}`) : filler(doc));
      right.append(p.right ? renderLine(doc, p.right, file, `r${p.right.newNo ?? ""}`) : filler(doc));
    }
    const side = doc.createElement("div");
    side.className = "side";
    side.append(left, right);
    body.append(side);
  };

  const focusBlock = (idx: number) => {
    if (!blocks.length) return;
    active = (idx + blocks.length) % blocks.length;
    const b = blocks[active];
    const target = body.querySelector<HTMLElement>(`[data-key="r${b.start}"], [data-key="l${rows[b.start].oldNo ?? ""}"]`);
    flash(target ?? body.querySelector<HTMLElement>(".r"));
    for (const el of Array.from(list.querySelectorAll(".li"))) el.classList.toggle("on", Number((el as HTMLElement).dataset.i) === active);
    list.querySelector<HTMLElement>(`.li[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" });
  };

  const renderList = () => {
    list.textContent = "";
    if (!blocks.length) {
      const ok = doc.createElement("div");
      ok.className = "li";
      ok.textContent = "两版内容一致";
      list.append(ok);
      return;
    }
    blocks.forEach((b, i) => {
      const li = doc.createElement("button");
      li.className = "li" + (i === active ? " on" : "");
      li.dataset.i = String(i);
      li.innerHTML = `<span class="add">+${b.added}</span> <span class="del">-${b.removed}</span>`;
      const b2 = doc.createElement("b");
      b2.textContent = b.sample || `第 ${b.start + 1} 行`;
      li.append(b2);
      li.onclick = () => focusBlock(i);
      list.append(li);
    });
  };

  splitBtn.onclick = () => {
    split = !split;
    splitBtn.classList.toggle("on", split);
    splitBtn.textContent = split ? "单栏" : "左右并排";
    renderBody();
  };
  prev.onclick = () => focusBlock(active < 0 ? blocks.length - 1 : active - 1);
  next.onclick = () => focusBlock(active < 0 ? 0 : active + 1);
  host.addEventListener("keydown", (e) => {
    if (e.key === "n") next.click();
    if (e.key === "p") prev.click();
    if (e.key === "Escape") host.remove();
  });

  renderBody();
  renderList();

  const foot = doc.createElement("div");
  foot.className = "ft";
  foot.textContent = "文件不出这台机器 · n / p 切换改动";
  if (diff.localUrl) {
    const link = doc.createElement("a");
    link.href = diff.localUrl;
    link.target = "_blank";
    link.rel = "noreferrer";
    link.textContent = "在完整视图里打开 ↗";
    foot.append(link);
  }
  if (rows.length > MAX_ROWS) {
    const more = doc.createElement("span");
    more.textContent = `· 仅显示前 ${MAX_ROWS} 行（共 ${rows.length} 行）`;
    foot.append(more);
  }

  host.append(style, head, wrap, foot);
  try {
    doc.body.append(host);
  } catch (e) {
    // Report rather than disappear: a panel that silently does not appear is indistinguishable
    // from an extension that is not installed.
    throw new Error("inline panel: could not attach (" + String(e).slice(0, 120) + ")");
  }
  if (!doc.getElementById(HOST_ID)) {
    // The host was appended and then removed by something else on the page. Leave a marker so the
    // next check can tell this apart from a throw.
    doc.documentElement.setAttribute("data-diffs-work-panel", "detached");
  } else {
    doc.documentElement.setAttribute("data-diffs-work-panel", "attached");
  }
  return () => host.remove();
}