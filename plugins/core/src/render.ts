import { alignSplitRows, type SplitRow } from "../../../packages/diff-ui/src/lib/pierre-model";
/**
 * Terminal rendering for diffs.work comparisons — the headless counterpart of the web view.
 *
 * The web view's "Sem" tab renders `semantic.hunks`: moves are labelled, updates are paired, and
 * changes carry word-level segments. The plain `hunks` are the raw +/- line diff underneath. This
 * renderer makes the SEMANTIC view primary — that is diffs.work's advantage over plain `git diff` —
 * and keeps the line detail underneath it so nothing is lost.
 *
 * Borrowed from omnidiff's headless renderer: hand-written ANSI, semantic colours (add green /
 * delete red / change yellow / move grey), a marker gutter, move annotations, and NO_COLOR support.
 * Nothing here starts a browser or a server.
 */
import type { CompareResult } from "@diffs/diff-tool";

export type ColorMode = "auto" | "always" | "never";

export function colorEnabled(mode: ColorMode, env: NodeJS.ProcessEnv = process.env): boolean {
  if (mode === "never") return false;
  if (mode === "always") return true;
  if (env.NO_COLOR && env.NO_COLOR !== "") return env.FORCE_COLOR ? true : false;
  return true;
}

const SGR = {
  reset: "\x1b[0m", bold: "\x1b[1m", dim: "\x1b[2m",
  red: "\x1b[31m", green: "\x1b[32m", yellow: "\x1b[33m",
  chrome: "\x1b[90m", cyan: "\x1b[36m",
  // Intra-line emphasis: background so a changed token pops against the line's base colour.
  bgRed: "\x1b[41;97m",   // red bg, bright text — a deleted token
  bgGreen: "\x1b[42;30m", // green bg, dark text — an inserted token
};
type Paint = (s: string) => string;

function painters(on: boolean): Record<keyof typeof SGR, Paint> {
  if (!on) return Object.fromEntries(Object.keys(SGR).map((k) => [k, (s: string) => s])) as Record<keyof typeof SGR, Paint>;
  return Object.fromEntries(
    Object.entries(SGR).map(([k, code]) => [k, (s: string) => s ? `${code}${s}${SGR.reset}` : s]),
  ) as Record<keyof typeof SGR, Paint>;
}

const DOC_FAMILIES = new Set(["docx", "xlsx", "pptx", "pdf"]);

// Semantic line kinds from rust-engine.ts.
type Seg = { op: "same" | "ins" | "del"; text: string } | null | undefined;
interface SemLine {
  kind: string;
  oldNo?: number | null;
  newNo?: number | null;
  text?: string;
  segments?: Seg;
  moveFrom?: { start: number; end: number };
  moveTo?: { start: number; end: number };
}
interface SemHunk {
  operation: string;
  beforeStart?: number; beforeEnd?: number;
  afterStart?: number; afterEnd?: number;
  lines: SemLine[];
}

function segPaint(op: string): keyof typeof SGR {
  if (op === "ins") return "green";
  if (op === "del") return "red";
  return "reset";
}

/**
 * Render a row's content with colour: the base operation colour always applies to the whole line
 * (so coloured diff reads at a glance, like plain git diff). When word-level segments exist, the
 * changed tokens get a BACKGROUND highlight on top — a one-character edit is then visible inside
 * an otherwise unchanged line.
 */
function renderBody(
  text: string | undefined,
  segments: Seg,
  base: keyof typeof SGR,
  P: Record<keyof typeof SGR, Paint>,
  plain = false,
): string {
  const raw = text ?? "";
  if (!segments?.length) return P[base](raw);
  let out = "";
  for (const s of segments) {
    if (s.op === "ins") out += plain ? `[+${s.text}+]` : P.bgGreen(s.text);
    else if (s.op === "del") out += plain ? `[-${s.text}-]` : P.bgRed(s.text);
    else out += P[base](s.text); // unchanged part keeps the line's base colour
  }
  return out;
}

/**
 * Word-level segments between two strings (LCS over tokens). Used for xlsx cells where the kernel
 * gives old/new text but no segments: "30 → 35" highlights only the changed digits. Returns null
 * when they share nothing (a plain −/+ pair is then clearer).
 */
/**
 * Character-level old→new segments, the terminal twin of the website's single-column inline
 * diff: unchanged runs stay in the line's colour, deleted runs get a red background and inserted
 * runs a green one. The merged `old → new` arrow string lost that per-character detail.
 */
/**
 * Same inline-merge rule as the website's single column: a replacement is one edit when it keeps
 * the declared/assigned subject. Unrelated short lines (a bare `5` → `7`) also merge; longer
 * lines with no shared tokens stay as separate −/+ rows.
 */
function subjectOf(text: string): string | null {
  const t = text.trim();
  const m = t.match(/^(?:pub\s+)?fn\s+([A-Za-z_$][\w$]*)/)
    ?? t.match(/^def\s+([A-Za-z_$][\w$]*)/)
    ?? t.match(/^([A-Za-z_$][\w$]*)\s*=/);
  return m ? m[1] : null;
}

function shouldMergeInline(before: string, after: string): boolean {
  const a = subjectOf(before), b = subjectOf(after);
  if (a || b) return a != null && a === b;
  if (before.trim().length < 12 && after.trim().length < 12) return true;
  const ta = before.match(/\S+/g) ?? [];
  const tb = after.match(/\S+/g) ?? [];
  const setB = new Set(tb);
  return ta.filter((t) => setB.has(t)).length / Math.max(ta.length, tb.length, 1) >= 0.4;
}

function charInlineSegments(before: string, after: string): Seg {
  const a = Array.from(before), b = Array.from(after);
  const n = a.length, m = b.length;
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1)
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  if (dp[0][0] / Math.max(n, m, 1) < 0.25) return null;
  const segs: Array<{ op: "same" | "ins" | "del"; text: string }> = [];
  const push = (op: "same" | "ins" | "del", ch: string) => {
    const last = segs[segs.length - 1];
    if (last && last.op === op) last.text += ch;
    else segs.push({ op, text: ch });
  };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { push("same", a[i]); i += 1; j += 1; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) push("del", a[i++]);
    else push("ins", b[j++]);
  }
  while (i < n) push("del", a[i++]);
  while (j < m) push("ins", b[j++]);
  return segs;
}

function wordSegments(oldText: string, newText: string): Seg {
  const a = oldText.match(/\S+\s*/g) ?? [];
  const b = newText.match(/\S+\s*/g) ?? [];
  const n = a.length, m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i -= 1) for (let j = m - 1; j >= 0; j -= 1)
    dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const keepA = new Set<number>(), keepB = new Set<number>();
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { keepA.add(i); keepB.add(j); i += 1; j += 1; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i += 1;
    else j += 1;
  }
  if (keepA.size === 0 || keepA.size / Math.max(n, m) < 0.25) return null;
  const ordered: Array<{ op: "same" | "ins" | "del"; text: string }> = [];
  i = 0; j = 0;
  while (i < n || j < m) {
    if (i < n && keepA.has(i)) {
      ordered.push({ op: "same", text: a[i] }); i += 1; j += 1;
      while (j < m && !keepB.has(j)) { ordered.push({ op: "ins", text: b[j] }); j += 1; }
    } else if (i < n && !keepA.has(i)) { ordered.push({ op: "del", text: a[i] }); i += 1; }
    else if (j < m) { ordered.push({ op: "ins", text: b[j] }); j += 1; }
  }
  return ordered.filter((s) => s.text.length > 0);
}

/**
 * The kernel splits one edited paragraph into two revisions: one with `del` segments ("old text")
 * and the next with `ins` segments ("new text"), whose `same` parts are identical. Merge such a
 * pair into a single row whose segments carry both del and ins, so a renderer draws one line.
 */
function mergePairedSegments(lines: Array<SemLine & { paired?: boolean }>): Array<SemLine & { paired?: boolean }> {
  const sameOf = (segs: Seg) => (segs ?? []).filter((s) => s?.op === "same").map((s) => s.text).join("");
  const delRows = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.paired && l.segments?.some((s) => s?.op === "del"));
  const insRows = lines.map((l, i) => ({ l, i })).filter(({ l }) => l.paired && l.segments?.some((s) => s?.op === "ins"));
  const used = new Set<number>();
  // Merge by matching shared "same" text, ignoring adjacency (word interleaves other edits).
  for (const d of delRows) {
    const match = insRows.find((x) => !used.has(x.i) && sameOf(x.l.segments) === sameOf(d.l.segments));
    if (!match) continue;
    used.add(match.i);
    const cur = d.l, next = match.l;
    const firstSame: Array<{ op: "same"; text: string }> = [];
    const dels: Array<{ op: "del"; text: string }> = [];
    let seenDel = false;
    for (const s of cur.segments!) {
      if (!s) continue;
      if (s.op === "del") seenDel = true;
      if (!seenDel && s.op === "same") firstSame.push({ op: "same", text: s.text });
      else if (s.op === "del") dels.push({ op: "del", text: s.text });
    }
    const ins: Array<{ op: "ins"; text: string }> = [];
    const tailSame: Array<{ op: "same"; text: string }> = [];
    let seenIns = false;
    for (const s of next.segments!) {
      if (!s) continue;
      if (s.op === "ins") seenIns = true;
      if (!seenIns && s.op === "same") continue;
      else if (s.op === "ins") ins.push({ op: "ins", text: s.text });
      else if (s.op === "same") tailSame.push({ op: "same", text: s.text });
    }
    (cur as any)._merged = [...firstSame, ...dels, ...ins, ...tailSame];
  }
  const out: Array<SemLine & { paired?: boolean }> = [];
  for (let i = 0; i < lines.length; i += 1) {
    const l = lines[i];
    const m = (l as any)._merged as Seg | undefined;
    if (m) out.push({ ...l, segments: m });
    else if (insRows.some((x) => x.i === i) && used.has(i)) continue; // already folded into a del row
    else out.push(l);
  }
  return out;
}

function opLabel(op: string): { tag: string; p: keyof typeof SGR } {
  switch (op) {
    case "renamed": return { tag: "重命名", p: "cyan" };
    case "move": return { tag: "移动", p: "chrome" };
    case "update": return { tag: "修改", p: "yellow" };
    case "insert": case "added": return { tag: "新增", p: "green" };
    case "delete": case "deleted": return { tag: "删除", p: "red" };
    case "reformatted": return { tag: "仅格式", p: "dim" };
    case "extracted": return { tag: "抽取函数", p: "cyan" };
    case "inlined": return { tag: "内联函数", p: "cyan" };
    default: return { tag: op, p: "dim" };
  }
}

export interface RenderOptions {
  color?: ColorMode;
  /** Override the displayed file path (git passes a temp blob path; use the real repo path). */
  label?: string;
  context?: number;
  maxLines?: number;
  /** Show AST column-level details. Off by default — too noisy for most diffs. */
  ast?: boolean;
  /** Show the site's "By syntax" semantic counters + rename/extract labels. Off by default. */
  syntax?: boolean;
}

/**
 * Render a CompareResult to a readable terminal string: a compact semantic headline, then the
 * semantic hunks, then (optionally) the line-level detail. Semantic data wins; plain hunks are the
 * fallback when the engine had no semantic result.
 */
export function renderTerminal(result: CompareResult, opts: RenderOptions = {}): string {
  const useColor = colorEnabled(opts.color ?? "auto");
  const P = painters(useColor);
  const plain = !useColor; // in plain text, bracket changed tokens so "30→45" stays legible
  const out: string[] = [];
  const sem = result.semantic;
  const semHunks: SemHunk[] = (sem?.hunks as unknown as SemHunk[]) ?? [];
  const isDoc = DOC_FAMILIES.has(result.family);
  const label = opts.label || result.oldLabel;
  const maxLines = opts.maxLines ?? 240;

  // 1. Headline — mirror the site's DEFAULT (By block) header exactly:
  //    "<n> changed block(s) · +A/-R · S symbol(s) touched" / "rules-core.wasm" / "<x>+ / <y>~ sym".
  // The site gets this from kernel `ls_diff`+`sem`; `compareFiles()` surfaces the same ingredients.
  out.push(P.bold(`▎${label}`));
  const sym = result.symbols;
  const a = (result as unknown as { ast?: { engine?: string; updates?: number; moves?: number; inserts?: number; deletes?: number } }).ast;
  const touched = sym ? new Set([...sym.added, ...sym.removed]).size : 0;
  const blocks = sem?.hunks?.length ?? result.hunks.length;
  const headBits = [`${blocks} changed block(s)`, `+${result.added}/-${result.removed}`];
  if (touched) headBits.push(`${touched} symbol(s) touched`);
  out.push(`  ${headBits.join(" · ")}`);
  // The site labels the kernel simply "rules-core.wasm"; mirror that label (the engine field
  // already tells us the kernel is present, so show the same badge text as the site).
  if (sem?.engine || a?.engine) out.push(`  ${P.chrome("rules-core.wasm")}`);
  if (sym && (sym.added.length || sym.removed.length)) {
    // ponytail: the site shows net added symbols and "changed" ones on one line. A rename is one
    // removed + one added, so count it as changed; a pure add counts as added.
    const add = new Set(sym.added);
    const del = new Set(sym.removed);
    let added = 0, changed = 0;
    for (const n of add) if (!del.has(n)) added += 1;
    for (const n of del) if (!add.has(n)) changed += 1;
    out.push(`  ${added}+ / ${changed}~ sym`);
  }

  // Syntax-only details (the site's "By syntax" tab): AST operation counters + whole-change
  // explanations. Hidden by default so the terminal matches the site's DEFAULT (By block) header.
  if (opts.syntax) {
    const parts: string[] = [];
    if (a?.updates) parts.push(P.yellow(`~${a.updates} 改`));
    if (a?.moves) parts.push(P.chrome(`↔${a.moves} 移动`));
    if (a?.inserts) parts.push(P.green(`+${a.inserts} 增`));
    if (a?.deletes) parts.push(P.red(`−${a.deletes} 删`));
    const why: string[] = [];
    const rn = result.rename as (typeof result.rename & { all?: Array<{ from: string; to: string }> }) | undefined;
    if (rn?.all?.length) why.push(rn.all.map((x) => `重命名 ${x.from} → ${x.to}`).join(" · "));
    else if (rn) why.push(`重命名 ${rn.from} → ${rn.to}`);
    if (result.extracted) why.push(`抽取函数 ${result.extracted.helper} ← ${result.extracted.caller}`);
    if (result.inlined) why.push(`内联函数 ${result.inlined.helper} → ${result.inlined.caller}`);
    if (parts.length) out.push(`  ${parts.join("  ")}`);
    if (why.length) out.push(`  ${P.cyan(why.join(" · "))}`);
  }

  // 2. Semantic body, ordered by the NEW file's line numbers.
  //
  // The engine emits semantic hunks grouped by OPERATION (a moved block here, an edited region
  // there), so printing hunks one by one makes the reader jump backwards and forwards. Instead we
  // flatten every semantic row, dedupe the overlaps, and sort by the row's position in the new
  // file. Deleted rows (no newNo) are anchored just before the next surviving row, so a `−` sits
  // immediately above the `+` it replaced. Operation labels become inline annotations at the
  // exact spot they occur, not section headers that fragment the file.
  let printed = 0;
  let lastAnnotation = "";
  const renderLine = (l: SemLine) => {
    if (printed >= maxLines) return;
    printed += 1;
    const kind = l.kind;
    const oldNo = l.oldNo == null ? "    " : String(l.oldNo).padStart(4);
    const newNo = l.newNo == null ? "    " : String(l.newNo).padStart(4);
    let mark = " ", col: keyof typeof SGR = "reset";
    switch (kind) {
      case "move": mark = "⇅"; col = "chrome"; break;
      case "upd-del": case "del": mark = "−"; col = "red"; break;
      case "upd-ins": case "ins": mark = "+"; col = "green"; break;
      case "docupd": mark = "~"; col = "yellow"; break;
      case "ctx": mark = " "; col = "dim"; break;
      default: mark = "·"; col = "dim"; break;
    }
    const body = renderBody(l.text ?? "", l.segments, col, P, plain);
    // One number column, the NEW file's — the same spine the website's one-column view uses. A
    // deletion has no new number, so its line prints blank there and the `−` glyph carries the
    // meaning; printing the old number in the same column would make two different files' numbering
    // look like one.
    // The website's single column prints `newNo` + compact origin + symbol, with a short gray
    // annotation at the far right. Match that shape here instead of the old `mv`/`dl` tag column.
    // Each moved row keeps ITS OWN source line, not the block start. A row's `oldNo` is the
    // faithful source; `moveFrom` is only a fallback when the engine omits it.
    const fromLine = l.oldNo != null ? l.oldNo + 1 : l.moveFrom ? l.moveFrom.start + 1 : null;
    const origin = kind === "move" && fromLine != null ? String(fromLine) : "";
    const gutter = `${newNo.trimEnd().padStart(4)} ${origin}${mark}`;
    let annotation = (l as SemLine & { annotation?: string }).annotation
      ?? (kind === "move" ? "moved" : "");
    // One label per block, like the single column.
    if (annotation && annotation === lastAnnotation) annotation = "";
    lastAnnotation = annotation || (kind === "ctx" ? "" : lastAnnotation);
    out.push(`${P[col](gutter)} ${body}${annotation ? "  " + P.chrome(annotation) : ""}`);
  };

  if (semHunks.length) {
    // The site's single column and this terminal share ONE row model. Align the kernel hunks with
    // the same function the website uses, then print those rows: same order, same types, same
    // inline marks and gray annotations. No second set of heuristics left to drift.
    const aligned = alignSplitRows(semHunks as never).rows;
    const glyph = (t: string): string =>
      t === "move" || t === "move-edit" ? "⇅"
      : t === "inlined" ? "↙"
      : t === "add" || t === "extracted" ? "+"
      : t === "del" ? "−"
      : t === "edit" || t === "renamed" ? "~" : " ";
    const tone = (t: string): keyof typeof SGR =>
      t === "move" || t === "move-edit" ? "chrome"
      : t === "inlined" ? "cyan"
      : t === "add" || t === "extracted" ? "green"
      : t === "del" ? "red"
      : t === "edit" || t === "renamed" ? "yellow" : "dim";
    const note = (t: string): string =>
      t === "move" || t === "move-edit" ? "moved"
      : t === "inlined" ? "inlined"
      : t === "extracted" ? "extracted"
      : t === "renamed" ? "renamed" : "";
    let lastNote = "";
    let pendingDels: SplitRow[] = [];
    const printRow = (r: SplitRow, textOverride?: string, segments?: Seg) => {
      if (printed >= maxLines) return;
      printed += 1;
      const col = tone(r.type);
      const from = (r.type === "move" || r.type === "move-edit" || r.type === "inlined" || r.type === "extracted")
        && r.left?.line != null ? String(r.left.line) : "";
      const no = r.right?.line == null ? "    " : String(r.right.line).padStart(4);
      const body = renderBody(textOverride ?? r.right?.text ?? r.left?.text ?? "", segments, col, P, plain);
      let annotation = note(r.type);
      if (annotation && annotation === lastNote) annotation = "";
      lastNote = annotation || (r.type === "context" || r.type === "del" ? "" : lastNote);
      out.push(`${P[col](`${no} ${from}${glyph(r.type)}`)} ${body}${annotation ? "  " + P.chrome(annotation) : ""}`);
    };
    const flushDels = () => {
      if (!pendingDels.length) return;
      const texts = pendingDels.map((r) => r.left?.text ?? "");
      // A single deletion needs no count — the `−` glyph already says it. Only a block of
      // two or more gets the `−N lines` summary, matching the website's single column.
      printRow(pendingDels[0], texts.length > 1 ? `${texts[0]}  (−${texts.length} lines)` : texts[0]);
      pendingDels = [];
    };
    for (const r of aligned) {
      if (r.type === "del") { pendingDels.push(r); continue; }
      flushDels();
      const before = r.left?.text, after = r.right?.text;
      if (before && after && before !== after) {
        printRow(r, after, charInlineSegments(before, after) ?? undefined);
      } else {
        printRow(r);
      }
    }
    flushDels();
    } else {
    // Fallback: plain line diff (no semantic result available). Code/text use the shared path.
    // Document families (docx/xlsx/pptx/pdf) have their own row model: no line numbers, word-level
    // `segments` when the kernel paired two paragraphs, and literal "old → new" text otherwise.
    let identicalRows = 0;
    let realRows = 0;
    for (const h of result.hunks) {
      if (printed >= maxLines) break;
      out.push("", P.chrome(h.header));

      // xlsx: the kernel reports each cell as op=add/remove/update with a `ref` (cell address).
      // Pair them by ref and print ONE row per cell — "C4: 30 → 35" — instead of orphaned
      // "− C4 30" / "+ C4 35" lines the reader cannot connect.
      if (result.family === "xlsx" && h.lines.some((l) => (l as { ref?: string }).ref)) {
        type Cell = { old: string; new: string; ops: string[] };
        const byRef = new Map<string, Cell>();
        const order: string[] = [];
        for (const l of h.lines) {
          const c = l as { ref?: string; op?: string; cellOld?: string; cellNew?: string };
          if (!c.ref) continue;
          if (!byRef.has(c.ref)) { byRef.set(c.ref, { old: "", new: "", ops: [] }); order.push(c.ref); }
          const cell = byRef.get(c.ref)!;
          cell.ops.push(c.op ?? "");
          if (c.cellOld) cell.old = c.cellOld;
          if (c.cellNew) cell.new = c.cellNew;
        }
        for (const ref of order) {
          if (printed >= maxLines) break;
          const cell = byRef.get(ref)!;
          const o = cell.old.trim();
          const n = cell.new.trim();
          if (!(o || n)) continue;
          realRows += 1;
          if (o && n) {
            // A cell changed: show old→new with word-level highlight when the two are similar.
            const segs = wordSegments(o, n);
            out.push(`  ${P.yellow(`${ref}:`)} ${segs ? renderBody(`${o} → ${n}`, segs, "yellow", P, plain) : `${P.red(o)} ${P.chrome("→")} ${P.green(n)}`}`);
          } else if (n) {
            out.push(`  ${P.green(`+ ${ref}: ${n}`)}`);
          } else {
            out.push(`  ${P.red(`− ${ref}: ${o}`)}`);
          }
        }
        continue;
      }

      // Merge adjacent paired rows: the kernel splits one paragraph edit into a `del`-segments
      // row and an `ins`-segments row with matching `same` text. Show them as ONE row so the
      // reader sees "交付：… [30→45] 日内交付" instead of two parallel "~" lines.
      const mergedLines = mergePairedSegments(h.lines as unknown as Array<SemLine & { paired?: boolean }>);

      for (const l of mergedLines) {
        if (printed >= maxLines) break;
        const raw = l.text ?? "";
        // OPC move revision (e.g. a swapped slide): the kernel reported from/to. Show the
        // permutation explicitly instead of the misleading "X → X" identical row.
        if ((l as { kind?: string }).kind === "move") {
          const mv = l as { from?: string; to?: string };
          const label = (n: string) => (result.family === "pptx" ? `第 ${n} 页` : `位置 ${n}`);
          const where = mv.from && mv.to ? `${label(mv.from)} → ${label(mv.to)}  ` : "";
          realRows += 1;
          out.push(`  ${P.chrome(`↳ 移动  ${where}${raw.trim()}`)}`);
          continue;
        }
        // Word-level segments: render as one row with a ~ marker and highlighted tokens.
        if (l.segments?.length) {
          realRows += 1;
          renderLine({ kind: "docupd", text: raw, segments: l.segments as Seg } as SemLine);
          continue;
        }
        if (isDoc) {
          // Respect the engine's explicit insert/delete kind when there is no paired text to split.
          if (l.kind === "insert") { realRows += 1; renderLine({ kind: "ins", text: raw } as SemLine); continue; }
          if (l.kind === "delete") { realRows += 1; renderLine({ kind: "del", text: raw } as SemLine); continue; }
          // Move hint like "…（第 4 行 → 第 1 行）" — keep it, it is a real semantic signal.
          const moveHint = raw.match(/^(.*)\s*（第 (\d+) 行 → 第 (\d+) 行）$/);
          if (moveHint) {
            realRows += 1;
            out.push(`  ${P.chrome(`↳ ${moveHint[1].trim()}  ${moveHint[2]} → ${moveHint[3]}`)}`);
            continue;
          }
          // "old → new" with no segments: split into two explicit rows so the replacement is visible.
          const arrow = raw.match(/^(.*?)\s*→\s*(.*)$/);
          if (arrow && arrow[1].trim() && arrow[2].trim()) {
            if (arrow[1].trim() !== arrow[2].trim()) {
              realRows += 1;
              renderLine({ kind: "del", text: arrow[1].trim() } as SemLine);
              renderLine({ kind: "ins", text: arrow[2].trim() } as SemLine);
            } else {
              // "X → X": the part/content is identical on both sides. The engine uses title
              // pairing, so a slide swap reports no add/delete — show what each page now holds so
              // the reader can see the permutation themselves (the data has no explicit move).
              identicalRows += 1;
              out.push(`  ${P.dim(`= ${arrow[1].trim()}`)}`);
            }
            continue;
          }
          // Bare add/delete row (" → text" / "text → "): one side only.
          const onlyNew = raw.match(/^\s*→\s*(.+)$/);
          const onlyOld = raw.match(/^(.+?)\s*→\s*$/);
          if (onlyNew) { realRows += 1; renderLine({ kind: "ins", text: onlyNew[1] } as SemLine); continue; }
          if (onlyOld) { realRows += 1; renderLine({ kind: "del", text: onlyOld[1] } as SemLine); continue; }
          realRows += 1;
          renderLine({ kind: "docupd", text: raw } as SemLine);
          continue;
        }
        // Code / text.
        const kind = l.kind === "insert" ? "ins" : l.kind === "delete" ? "del"
          : l.kind === "update" ? "upd-ins" : "ctx";
        renderLine({ kind, oldNo: l.oldLine, newNo: l.newLine, text: raw } as SemLine);
      }
    }
    // An all-identical comparison (e.g. two slides swapped whose content is byte-identical) has
    // hunks but nothing to print. Say so explicitly instead of leaving mystery empty sections.
    if (realRows === 0 && identicalRows > 0) {
      out.push(`  ${P.dim("内容无实质变化（仅顺序调整，按标题/内容配对后相同）")}`);
    }
  }

  // 3. AST column-level detail — opt-in, since it is noisy on refactors.
  if (opts.ast && result.ast?.before?.hunks?.length) {
    out.push("", P.dim("AST 列级"));
    for (const h of result.ast.before.hunks.slice(0, 15)) {
      const r0 = h.range;
      const { tag, p } = opLabel(h.operation);
      const loc = r0 ? `${r0.start_row + 1}:${r0.start_column + 1}` : "";
      const target = h.move_target ? ` → ${h.move_target.start_row + 1}:${h.move_target.start_column + 1}` : "";
      out.push(`  ${P[p](tag.padEnd(5))} ${P.dim(loc + target)}  ${(h.text ?? "").slice(0, 64)}`);
    }
  }

  if (result.truncated) out.push("", P.dim("… 输出已截断"));
  if (result.note && result.note !== result.summary) out.push(P.dim(result.note));
  return out.join("\n");
}

/** Compact one-line rendering for conversation hooks / cards. */
export function renderCompact(result: CompareResult, P = painters(true)): string {
  const c = result.counts;
  const parts = [`+${result.added}/−${result.removed}`];
  if (result.semantic?.moves) parts.push(`移${result.semantic.moves}`);
  if (result.semantic?.updates) parts.push(`改${result.semantic.updates}`);
  const detail = c ? ` (${c.added}+/${c.removed}-/${c.changed}~)` : "";
  return `${P.bold(result.summary)}${detail}`;
}
