/**
 * PDF object-level diff.
 *
 * Not a raster comparison: both files are opened with pdf.js, every page's text
 * layer is read with `getTextContent()`, items are reconstructed into lines with
 * their positions, and the two documents are aligned page by page. Each changed
 * line keeps the source rectangles of its items, so the viewer can draw exact
 * highlight boxes over a freshly rendered page.
 *
 * Limitation, stated in the UI: a page without a text layer (a scan) has nothing
 * to compare here — it is reported as "no text layer" instead of pretending.
 */
import { loadPdfjs } from "@diffs/engine-bundle";

export interface PdfLine {
  page: number;
  /** vertical position in PDF user space (top-down, pt) */
  y: number;
  x: number;
  text: string;
  /** rectangles of the items on this line, PDF user space */
  rects: Array<{ x: number; y: number; w: number; h: number }>;
}

export interface PdfDoc {
  pages: number;
  width: number;
  height: number;
  lines: PdfLine[];
  /** pages that carried no extractable text (scans) */
  emptyPages: number[];
}

export type PdfOp = "equal" | "added" | "removed" | "changed" | "moved";

export interface PdfRow {
  op: PdfOp;
  /** 1-based page number in the new file (or the old one when removed) */
  page: number;
  old?: PdfLine;
  new?: PdfLine;
  /** inline word diff: segments with their op */
  inline?: Array<{ op: "equal" | "ins" | "del"; text: string }>;
}

export interface PdfDiff {
  rows: PdfRow[];
  added: number;
  removed: number;
  changed: number;
  /** Clauses whose text is unchanged but whose position moved. */
  moved: number;
  pages: number;
  oldPages: number;
  newPages: number;
  emptyPages: number[];
  summary: string;
}

interface RawItem {
  str: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function readDoc(bytes: ArrayBuffer): Promise<PdfDoc> {
  const { pdfjsLib } = await loadPdfjs();
  const api = pdfjsLib as any;
  // pdf.js transfers (detaches) the buffer it is handed, so it always gets a copy:
  // the caller's bytes are reused for rendering in the viewer.
  const doc = await api.getDocument({ data: new Uint8Array(bytes.slice(0)), isEvalSupported: false }).promise;
  const pageCount: number = doc.numPages;
  const lines: PdfLine[] = [];
  const emptyPages: number[] = [];
  let width = 595;
  let height = 842;

  for (let p = 1; p <= pageCount; p++) {
    const page = await doc.getPage(p);
    const viewport = page.getViewport({ scale: 1 });
    width = viewport.width;
    height = viewport.height;
    const content = await page.getTextContent();
    const items: RawItem[] = (content.items as any[])
      .filter((it) => typeof it.str === "string" && it.str.trim() !== "")
      .map((it) => {
        const tr: number[] = it.transform ?? [1, 0, 0, 1, 0, 0];
        const size = Math.hypot(tr[2] ?? 0, tr[3] ?? 0) || it.height || 10;
        return {
          str: it.str,
          x: tr[4] ?? 0,
          // `transform[5]` is the text *baseline*, and PDF space has its origin at the
          // bottom-left while the viewer draws top-down. Using the baseline as the top edge
          // put every box half a line too low, so a highlight covered the upper half of the
          // line and left the rest outside it.
          y: viewport.height - (tr[5] ?? 0) - size,
          w: typeof it.width === "number" ? it.width : it.str.length * size * 0.5,
          h: size * 1.15,
        };
      });
    if (!items.length) emptyPages.push(p);
    lines.push(...itemsToLines(items, p));
    page.cleanup();
  }
  return { pages: pageCount, width, height, lines, emptyPages };
}

/** Group text items into visual lines (same baseline, reading order). */
function itemsToLines(items: RawItem[], page: number): PdfLine[] {
  const sorted = [...items].sort((a, b) => (Math.abs(a.y - b.y) < 2 ? a.x - b.x : a.y - b.y));
  const out: PdfLine[] = [];
  for (const it of sorted) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.y - it.y) < Math.max(3, it.h * 0.5)) {
      // same line: keep a space when the items are visually apart (column gaps)
      const prev = last.rects[last.rects.length - 1];
      const gap = it.x - (prev.x + prev.w);
      if (gap > Math.max(2, it.h * 0.25) && !/\s$/.test(last.text)) last.text += " ";
      last.text += it.str;
      last.rects.push({ x: it.x, y: it.y, w: it.w, h: it.h });
    } else {
      out.push({
        page,
        y: it.y,
        x: it.x,
        text: it.str,
        rects: [{ x: it.x, y: it.y, w: it.w, h: it.h }],
      });
    }
  }
  return out.map((l) => ({ ...l, text: l.text.replace(/\s+/g, " ").trim() })).filter((l) => l.text);
}

function lcsAlign(a: string[], b: string[]): Array<{ op: "equal" | "del" | "ins"; ai?: number; bi?: number }> {
  const n = a.length;
  const m = b.length;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array<number>(m + 1).fill(0));
  for (let i = n - 1; i >= 0; i--) {
    for (let j = m - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const out: Array<{ op: "equal" | "del" | "ins"; ai?: number; bi?: number }> = [];
  let i = 0;
  let j = 0;
  const dels: number[] = [];
  const ins: number[] = [];
  // Emit a change run as ALL its deletions, then ALL its insertions.
  //
  // The old version walked the two lists in lockstep (`del[k], ins[k], del[k+1], …`), so the
  // callers saw an alternating sequence and grouped it wrongly: the character diff of a clause
  // then read as a single interleaved ribbon and the resulting text matched neither side.
  const flush = () => {
    for (const d of dels) out.push({ op: "del", ai: d });
    for (const i2 of ins) out.push({ op: "ins", bi: i2 });
    dels.length = 0;
    ins.length = 0;
  };
  while (i < n && j < m) {
    if (a[i] === b[j]) {
      flush();
      out.push({ op: "equal", ai: i, bi: j });
      i++;
      j++;
    } else if (dp[i + 1][j] >= dp[i][j + 1]) {
      dels.push(i++);
    } else {
      ins.push(j++);
    }
  }
  while (i < n) dels.push(i++);
  while (j < m) ins.push(j++);
  flush();
  return out;
}

/** Word-level inline diff between two changed lines. */
function inlineDiff(a: string, b: string): Array<{ op: "equal" | "ins" | "del"; text: string }> {
  // Whole words for Latin text, one token per character for CJK.
  //
  // The old splitter kept "各承担五成" as a single token, so a revised clause marked the whole
  // phrase and the reader could not see which characters moved — a ratio change read as a
  // rewritten sentence. Chinese has no spaces to split on, so a character is the smallest unit
  // that can honestly be marked.
  // CJK splits per character: there are no spaces, and a word-level tokenizer would keep
  // "各承担五成" as one token, marking the whole phrase instead of the two characters that moved.
  // Latin splits on word boundaries so `loadUser` → `fetchUser` marks only `load`/`fetch`.
  const toks = (s: string) =>
    s.match(/[\u3400-\u9fff\u3000-\u303f\uff00-\uffef]|[A-Za-z0-9_]+|\s+|[^\s]/g) ?? [];
  const A = toks(a);
  const B = toks(b);
  const ops = lcsAlign(A, B);
  // Group the ops into runs first, then emit each run as ONE segment: deletions and insertions
  // of the same run stay together (old text, then new text), instead of being interleaved
  // character by character. Interleaving produced a merged sentence that matched neither side —
  // measured: 各承担五成 → 按六四分担 came out as 各承按六四分担五成.
  type Seg = "equal" | "ins" | "del";
  const out: Array<{ op: Seg; text: string }> = [];
  let k = 0;
  while (k < ops.length) {
    if (ops[k].op === "equal") {
      let text = "";
      while (k < ops.length && ops[k].op === "equal") text += A[ops[k++].ai!];
      const last = out[out.length - 1];
      if (last && last.op === "equal") last.text += text;
      else out.push({ op: "equal", text });
      continue;
    }
    let del = "";
    let ins = "";
    while (k < ops.length && ops[k].op !== "equal") {
      const o = ops[k++];
      if (o.op === "del") del += A[o.ai!];
      else ins += B[o.bi!];
    }
    if (del) out.push({ op: "del", text: del });
    if (ins) out.push({ op: "ins", text: ins });
  }
  return out;
}

/**
 * How alike two lines are, 0..1.
 *
 * Used to decide what a change block really is. A pure line-level LCS can only say "equal" or
 * "different", so in the sample PDF — five clauses, two of which swap places and three of which
 * are reworded — it matched 2 of 5 lines and reported the other three as whole clauses deleted and
 * re-added. Pairing by similarity turns those into the edits they are.
 */
export function lineSimilarity(a: string, b: string): number {
  const na = a.replace(/\s+/g, "");
  const nb = b.replace(/\s+/g, "");
  if (!na && !nb) return 1;
  if (!na || !nb) return 0;
  if (na === nb) return 1;
  const m = na.length;
  const n = nb.length;
  const dp: number[][] = Array.from({ length: m + 1 }, () => new Array<number>(n + 1).fill(0));
  for (let i = m - 1; i >= 0; i--) {
    for (let j = n - 1; j >= 0; j--) {
      dp[i][j] = na[i] === nb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  return (2 * dp[0][0]) / (m + n);
}

/**
 * A block of removed lines against a block of added lines, paired by content.
 *
 * Only pairs above the threshold are called edits; anything left over is a genuine removal or
 * addition. Order is preserved on both sides — a line may be paired with the line opposite it,
 * never with one that comes after a line already paired — which is the property that keeps the
 * two columns readable.
 */
export function pairBySimilarity(
  olds: PdfLine[],
  news: PdfLine[],
  threshold = 0.34,
): Array<{ old?: PdfLine; new?: PdfLine; score: number }> {
  /**
   * Three passes, in order of how sure the pairing is:
   *
   * 1. identical text — a clause that only moved is the same clause;
   * 2. near-identical text — a reworded clause, above the similarity threshold;
   * 3. whatever is left is a real removal or addition.
   *
   * Doing the exact pass first matters: a reworded clause is often *more* like another reworded
   * clause than like its own former self, so a single greedy pass could pair a moved clause with
   * the wrong partner and report the original as deleted.
   */
  const out: Array<{ old?: PdfLine; new?: PdfLine; score: number }> = [];
  const usedOld = new Set<number>();
  const usedNew = new Set<number>();

  // pass 1: exact matches, preferred in order but able to cross (the clause moved up)
  for (let oi = 0; oi < olds.length; oi++) {
    if (usedOld.has(oi)) continue;
    const j = news.findIndex((nw, j2) => !usedNew.has(j2) && nw.text === olds[oi].text);
    if (j >= 0) {
      usedOld.add(oi);
      usedNew.add(j);
      out.push({ old: olds[oi], new: news[j], score: 1 });
    }
  }

  // pass 2: best remaining pair above the threshold, strongest first so a good match cannot be
  // stolen by a mediocre one that happens to come earlier
  const candidates: Array<{ oi: number; j: number; score: number }> = [];
  for (let oi = 0; oi < olds.length; oi++) {
    if (usedOld.has(oi)) continue;
    for (let j = 0; j < news.length; j++) {
      if (usedNew.has(j)) continue;
      const score = lineSimilarity(olds[oi].text, news[j].text);
      if (score >= threshold) candidates.push({ oi, j, score });
    }
  }
  candidates.sort((x, y) => y.score - x.score || x.oi - y.oi || x.j - y.j);
  for (const c of candidates) {
    if (usedOld.has(c.oi) || usedNew.has(c.j)) continue;
    usedOld.add(c.oi);
    usedNew.add(c.j);
    out.push({ old: olds[c.oi], new: news[c.j], score: c.score });
  }

  // pass 3: leftovers, in document order
  for (let oi = 0; oi < olds.length; oi++) if (!usedOld.has(oi)) out.push({ old: olds[oi], score: 0 });
  for (let j = 0; j < news.length; j++) if (!usedNew.has(j)) out.push({ new: news[j], score: 0 });

  // The list must stay in reading order on BOTH sides: order by the old line where there is one,
  // and place each pure addition just before the next paired line, so neither column jumps.
  const oldIndex = new Map(olds.map((l, i) => [l, i]));
  const newIndex = new Map(news.map((l, i) => [l, i]));
  out.sort((x, y) => {
    const ax = x.old ? oldIndex.get(x.old)! : Number.MAX_SAFE_INTEGER;
    const ay = y.old ? oldIndex.get(y.old)! : Number.MAX_SAFE_INTEGER;
    if (ax !== ay) return ax - ay;
    const bx = x.new ? newIndex.get(x.new)! : -1;
    const by = y.new ? newIndex.get(y.new)! : -1;
    return bx - by;
  });
  return out;
}

export async function diffPdf(oldBytes: ArrayBuffer, newBytes: ArrayBuffer): Promise<PdfDiff> {
  const [oldDoc, newDoc] = await Promise.all([readDoc(oldBytes), readDoc(newBytes)]);
  const oldText = oldDoc.lines.map((l) => l.text);
  const newText = newDoc.lines.map((l) => l.text);
  const ops = lcsAlign(oldText, newText);

  const rows: PdfRow[] = [];
  let added = 0;
  let removed = 0;
  let changed = 0;
  let moved = 0;

  /**
   * Emit one change region: everything the LCS could not match between two anchors.
   *
   * Inside a region, removed and added lines are paired by CONTENT (see `pairBySimilarity`), not
   * by position. Pairing position by position was the whole fidelity problem: the k-th deleted
   * line is generally not the k-th added one, and in the sample — five clauses, two reordered and
   * three reworded — the matcher reported three whole clauses deleted and re-added.
   */
  const emitRegion = (dels: PdfLine[], inss: PdfLine[]) => {
    if (!dels.length && !inss.length) return;
    for (const p of pairBySimilarity(dels, inss)) {
      if (p.old && p.new) {
        // If the inline diff finds nothing to mark, the two lines are identical — the kernel
        // paired them because the content matches but the position differs. That is a move, not
        // an edit: the viewer should say "moved" rather than drawing two identical lines.
        const segs = inlineDiff(p.old.text, p.new.text);
        const hasChange = segs.some((seg) => seg.op !== "equal");
        if (!hasChange) {
          // Identical text at a different position: the clause MOVED. It is not an edit (nothing
          // about the words changed) and it is not nothing (its position did), so it gets its own
          // op and the list shows `移动` with where it came from. Dropping it — which is what this
          // branch did first — left the reader unable to see that anything had been reordered.
          moved++;
          rows.push({
            op: "moved",
            page: p.new.page,
            old: p.old,
            new: p.new,
            inline: segs,
          });
        } else {
          changed++;
          rows.push({
            op: "changed",
            page: p.new.page,
            old: p.old,
            new: p.new,
            inline: segs,
          });
        }
      } else if (p.old) {
        removed++;
        rows.push({ op: "removed", page: p.old.page, old: p.old });
      } else if (p.new) {
        added++;
        rows.push({ op: "added", page: p.new.page, new: p.new });
      }
    }
  };

  const pushEqual = (o: { ai?: number; bi?: number }) => {
    rows.push({
      op: "equal",
      page: newDoc.lines[o.bi!].page,
      old: oldDoc.lines[o.ai!],
      new: newDoc.lines[o.bi!],
    });
  };

  /**
   * A change region spans from the first unmatched line to the line before the next anchor the
   * LCS matched. An `equal` line *inside* such a stretch is not an anchor: a moved clause makes
   * the LCS match a later line, and closing the region there would put the deletion and the
   * addition on opposite sides of it, where neither can be paired with the other.
   *
   * One shared line between two edits is treated the same way — it is part of the same rewrite.
   * Two or more consecutive shared lines are a real landmark and do close the region.
   */
  let dels: PdfLine[] = [];
  let inss: PdfLine[] = [];
  let anchor: Array<{ ai?: number; bi?: number }> = [];
  const flushAnchor = () => {
    while (anchor.length) pushEqual(anchor.shift()!);
  };

  for (let k = 0; k < ops.length; k++) {
    const o = ops[k];
    if (o.op === "del") {
      flushAnchor();
      dels.push(oldDoc.lines[o.ai!]);
      continue;
    }
    if (o.op === "ins") {
      flushAnchor();
      inss.push(newDoc.lines[o.bi!]);
      continue;
    }
    // an equal line: only an anchor for a region that has nothing pending
    if (!dels.length && !inss.length) {
      anchor.push(o);
      continue;
    }
    // inside a region — is this the start of a run of >= 2 equal lines, and are both sides
    // already represented? Then the region is over.
    let run = 0;
    while (k + run < ops.length && ops[k + run].op === "equal") run++;
    const bothSides = dels.length > 0 && inss.length > 0;
    if (run >= 2 && bothSides) {
      emitRegion(dels, inss);
      dels = [];
      inss = [];
      for (let x = 0; x < run; x++) pushEqual(ops[k + x]);
      k += run - 1;
      continue;
    }
    // otherwise this shared line belongs to the region: keep it on both sides so the region can
    // pair across it, and the line itself stays visible
    dels.push(oldDoc.lines[o.ai!]);
    inss.push(newDoc.lines[o.bi!]);
  }
  flushAnchor();
  emitRegion(dels, inss);

  return {
    rows,
    added,
    removed,
    changed,
    moved,
    pages: newDoc.pages,
    oldPages: oldDoc.pages,
    newPages: newDoc.pages,
    emptyPages: [...new Set([...oldDoc.emptyPages, ...newDoc.emptyPages])].sort((a, b) => a - b),
    summary: `${newDoc.pages} page(s) · +${added} / -${removed} / ~${changed}${moved ? ` / ⇅${moved}` : ""} lines`,
  };
}
