/**
 * diffs.work's own diff rendering, mounted inside the review panel.
 *
 * Uses the same view components as the website studio: `PierreSplitView` for
 * the aligned old|new panes and `UnifiedCodeView` for the one-column view,
 * both built from the site's `alignSplitRows` model. The panel keeps its
 * interaction chrome; only the body is ours.
 */
import * as React from 'react';
import { diffText } from '../../../../packages/core-text/src/index.ts';
import { diffMarkdown } from '../../../../packages/core-markdown/src/index.ts';
import { highlight } from '../../../../packages/diff-ui/src/lib/highlight.ts';
import {
  alignSplitRows,
  wordDiffMarks,
  type SemHunkLike,
  type CharMark,
} from '../../../../packages/diff-ui/src/lib/pierre-model.ts';
import { PierreSplitView } from '../../../../packages/diff-ui/src/views/pierre-split.tsx';
import { UnifiedCodeView, toUnifiedRows } from '../../../../packages/diff-ui/src/views/unified-code.tsx';
import { RichHunkView, type RichHunk } from '../../../../packages/diff-ui/src/views/hunk-view.tsx';
import { detectExtracted, detectInlined } from '../../../../packages/diff-tool/src/extracted.ts';
import type { SplitRow } from '../../../../packages/diff-ui/src/lib/pierre-model.ts';
import { DiffRuler } from '../../../../packages/diff-ui/src/views/diff-ruler.tsx';
import { rulerMarksFrom } from '../../../../packages/diff-ui/src/lib/ruler-marks.ts';
import { XlsxDiffView } from '../../../../packages/diff-ui/src/views/xlsx-view.tsx';
import { DocxFlowView } from '../../../../packages/diff-ui/src/views/docx-flow.tsx';
import { PptxDeckView } from '../../../../packages/diff-ui/src/views/pptx-deck.tsx';
import { PdfDiffView } from '../../../../packages/diff-ui/src/views/pdf-view.tsx';
import { diffPdf } from '../../../../packages/core-pdf/src/diff.ts';
import { DiffPane } from '../../../../packages/diff-ui/src/views/diff-pane.tsx';
import type { SemDiffResult } from '../../../../packages/diff-ui/src/views/semantic-view.tsx';

// The website loads pdf.js from its own origin; the DSH host does not ship that
// path, so point the engine at the bundle shipped by this plugin and served by
// its host route.
if (typeof window !== 'undefined') {
  (window as unknown as Record<string, unknown>).__BRV_PDFJS_BASE__ = '/diffs/engine/pdfjs/';
}
import { I18nProvider } from '../../../../packages/i18n/src/index.tsx';

/** Our line diff → the semantic hunk shape the site's split model consumes. */
function semHunksOf(oldText: string, newText: string): SemHunkLike[] {
  const result = diffText(oldText, newText, Number.MAX_SAFE_INTEGER);
  return result.hunks.map((h) => {
    const lines: SemHunkLike['lines'] = [];
    const src = h.lines;
    let i = 0;
    while (i < src.length) {
      const l = src[i];
      if (l.kind === 'equal') {
        lines.push({ kind: 'ctx', oldNo: l.oldLine ?? null, newNo: l.newLine ?? null, text: l.text });
        i += 1;
        continue;
      }
      const dels: typeof src = [];
      while (i < src.length && src[i].kind === 'delete') dels.push(src[i++]);
      const ins: typeof src = [];
      while (i < src.length && src[i].kind === 'insert') ins.push(src[i++]);
      // The website model pairs a replacement as upd-del + upd-ins so the two
      // halves stay on ONE row; plain del/ins columns cannot line up.
      const pairs = Math.min(dels.length, ins.length);
      for (let k = 0; k < pairs; k += 1) {
        lines.push({ kind: 'upd-del', oldNo: dels[k].oldLine ?? null, newNo: null, text: dels[k].text });
        lines.push({ kind: 'upd-ins', oldNo: null, newNo: ins[k].newLine ?? null, text: ins[k].text });
      }
      for (let k = pairs; k < dels.length; k += 1) {
        lines.push({ kind: 'del', oldNo: dels[k].oldLine ?? null, newNo: null, text: dels[k].text });
      }
      for (let k = pairs; k < ins.length; k += 1) {
        lines.push({ kind: 'ins', oldNo: null, newNo: ins[k].newLine ?? null, text: ins[k].text });
      }
    }
    return { operation: 'update', lines };
  });
}

function markdownHunksOf(oldText: string, newText: string): RichHunk[] {
  // The website uses the markdown-aware engine, which keeps block structure and
  // word-level marks; a plain line diff made .md rows read like raw source.
  return diffMarkdown(oldText, newText).hunks;
}

/**
 * The website kernel names an inlined helper; the line model alone misses it
 * when the helper's header is paired as a delete and its body as additions.
 * Use diffs.work's own `detectInlined` to tag those rows so the renderer draws
 * the ↙ marker and the `inlined` label, exactly as the site does.
 */
function markInlined(rows: SplitRow[], oldText: string, newText: string): SplitRow[] {
  const extracted = detectExtracted(oldText, newText);
  if (extracted) {
    const name = extracted.helper;
    rows = rows.map((row) => {
      const left = row.left?.text ?? '';
      const right = row.right?.text ?? '';
      if (left.includes(`function ${name}`) || right.includes(`function ${name}`) || left.includes(`${name}(`) || right.includes(`${name}(`)) {
        return { ...row, type: 'extracted' };
      }
      return row;
    });
  }
  const inlined = detectInlined(oldText, newText);
  if (!inlined) return rows;
  const helper = inlined.helper;
  const header = new RegExp(`(?:export\\s+)?function\\s+${helper}\\b`);
  const before = oldText.split('\n');
  const at = before.findIndex((line) => header.test(line));
  if (at < 0) return rows;
  const body = new Set<string>();
  for (let i = at + 1; i < before.length; i += 1) {
    const text = before[i].trim();
    if (text === '}') break;
    if (text.length > 2) body.add(text);
  }
  return rows.map((row) => {
    const left = row.left?.text.trim() ?? '';
    const named = (text: string) => text.includes(`function ${helper}`) || text.includes(`${helper}(`);
    // Only old-side occurrences belong to the inlined helper; new-only rows are
    // typically the extracted helper and must keep their own operation.
    const hit = row.left !== undefined && (named(left) || body.has(left));
    return hit ? { ...row, type: 'inlined' } : row;
  });
}

/** core-ooxml revisions carry old/new but no `kind`; the website family views need one. */
function withKind(revisions: unknown): any[] {
  if (!Array.isArray(revisions)) return [];
  return revisions.map((r: any) => ({
    ...r,
    kind: r.kind ?? (r.op === 'move' ? 'move' : r.old && r.new ? 'modify' : r.new ? 'insert' : r.old ? 'delete' : 'insert'),
  }));
}

export function WebsiteDiffView({ oldText, newText, file, split, family, familyData }: {
  oldText: string;
  newText: string;
  file: string;
  split: boolean;
  family?: string;
  familyData?: unknown;
}): React.ReactElement {
  const fd = familyData as Record<string, any> | undefined;
  const markdown = /\.(md|markdown|mdx)$/i.test(file);
  const [pdfState, setPdfState] = React.useState<{ diff: any; old: ArrayBuffer; new: ArrayBuffer } | null>(null);
  React.useEffect(() => {
    if (family !== 'pdf' || !fd || typeof fd.oldBytes !== 'string' || typeof fd.newBytes !== 'string') return;
    let alive = true;
    const decode = (b64: string): ArrayBuffer => {
      const bin = atob(b64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
      return bytes.buffer;
    };
    const oldBytes = decode(fd.oldBytes);
    const newBytes = decode(fd.newBytes);
    void diffPdf(oldBytes, newBytes).then((diff) => {
      if (alive) setPdfState({ diff, old: oldBytes, new: newBytes });
    }).catch(() => { if (alive) setPdfState(null); });
    return () => { alive = false; };
  }, [family, fd?.oldBytes, fd?.newBytes]);

  const hunks = React.useMemo(() => semHunksOf(oldText, newText), [oldText, newText]);
  const rich = React.useMemo(() => markdownHunksOf(oldText, newText), [oldText, newText]);
  const model = React.useMemo(() => {
    const aligned = alignSplitRows(hunks);
    const marked = markInlined(aligned.rows, oldText, newText);
    // A row carrying BOTH sides is an edit, never a pure add/delete. Without
    // this, the old column can show a green '+' for a new-only line that got
    // paired by position — exactly the left/right mismatch readers notice.
    const rows = marked.map((row) => {
      if ((row.type === 'add' || row.type === 'inlined') && row.left && row.right && row.type !== 'inlined') {
        return { ...row, type: 'edit' };
      }
      if (row.type === 'del' && row.left && row.right) return { ...row, type: 'edit' };
      return row;
    });
    return { ...aligned, rows };
  }, [hunks, oldText, newText]);
  const ruler = React.useMemo(() => rulerMarksFrom(hunks, model.rows.length + 1), [hunks, model.rows.length]);
  const marks = React.useMemo(() => {
    const oldMarks = new Map<string, CharMark[]>();
    const newMarks = new Map<string, CharMark[]>();
    for (const row of model.rows) {
      if (row.left && row.right) {
        const m = wordDiffMarks(row.left.text, row.right.text);
        oldMarks.set(row.key, m.old);
        newMarks.set(row.key, m.new);
      }
    }
    return { oldMarks, newMarks };
  }, [model.rows]);

  // Code/markdown cases rendered with the website's OWN DiffPane over the
  // kernel's semantic result (same `sem_diff` the studio calls). This is the
  // single source of truth for 改/移/增/删, word marks and move blocks — our
  // previous line-diff approximation could not reproduce it faithfully.
  if (fd && fd.sem && (fd.sem as SemDiffResult).hunks) {
    return <div style={{ height: '100%', maxHeight: '100%', minHeight: 0, overflow: 'hidden', boxSizing: 'border-box', paddingBottom: 80 }}>
      <I18nProvider>
        <DiffPane
          runId={0}
          mode="unified"
          twoPane={split}
          needsPaneFrame={false}
          file={file}
          sem={fd.sem as SemDiffResult}
          beforeText={oldText}
          afterText={newText}
        />
      </I18nProvider>
    </div>;
  }

  // Binary families use the website's own family views when the host supplied
  // structured diff data; text/markdown use the code views below.
  if (fd && typeof fd === 'object') {
    if (family === 'pdf' && (fd.pdfDiff || pdfState)) {
      const diff = fd.pdfDiff ?? pdfState?.diff;
      const decodeB64 = (b64: string): ArrayBuffer => {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
        return bytes.buffer;
      };
      const oldBytes = pdfState?.old ?? (typeof fd.oldBytes === 'string' ? decodeB64(fd.oldBytes) : new ArrayBuffer(0));
      const newBytes = pdfState?.new ?? (typeof fd.newBytes === 'string' ? decodeB64(fd.newBytes) : new ArrayBuffer(0));
      return <div style={{ height: '100%', maxHeight: '100%', minHeight: 0, overflow: 'auto', boxSizing: 'border-box', paddingBottom: 80 }}>
        <I18nProvider><PdfDiffView diff={diff} oldBytes={oldBytes} newBytes={newBytes} /></I18nProvider>
      </div>;
    }
    if (family === 'xlsx' && fd.diff) {
      return <div style={{ height: '100%', maxHeight: '100%', minHeight: 0, overflow: 'auto', boxSizing: 'border-box', paddingBottom: 80 }}><I18nProvider><XlsxDiffView diff={fd.diff} /></I18nProvider></div>;
    }
    if (family === 'docx' && Array.isArray(fd.revisions)) {
      return <div style={{ height: '100%', maxHeight: '100%', minHeight: 0, overflow: 'auto', boxSizing: 'border-box', paddingBottom: 80 }}>
        <I18nProvider><DocxFlowView changes={withKind(fd.revisions)} paragraphs={fd.paragraphs ?? []} oldParagraphs={fd.oldParagraphs ?? []} split={split} /></I18nProvider>
      </div>;
    }
    if (family === 'pptx' && Array.isArray(fd.revisions)) {
      const slides = new Set(fd.revisions.map((r: any) => r.part).filter(Boolean)).size;
      return <div style={{ height: '100%', maxHeight: '100%', minHeight: 0, overflow: 'auto', boxSizing: 'border-box', paddingBottom: 80 }}>
        <I18nProvider><PptxDeckView revisions={withKind(fd.revisions)} slides={slides} containers={[]} sideBySide={split} /></I18nProvider>
      </div>;
    }
  }

  if (markdown) {
    return <div style={{ height: '100%', maxHeight: '100%', minHeight: 0, overflow: 'auto', boxSizing: 'border-box', paddingBottom: 80 }}><RichHunkView hunks={rich} doc="md" file={file} /></div>;
  }

  const splitView = (
    <PierreSplitView
      rows={model.rows}
      connectors={model.connectors}
      folds={model.folds}
      oldMarks={marks.oldMarks}
      newMarks={marks.newMarks}
      tokensOf={(row, side) => {
        const text = side === 'old' ? row.left?.text : row.right?.text;
        if (text === undefined) return undefined;
        return highlight(text, file).tokens.map((t) => ({
          text: t.text,
          className: t.kind === null ? undefined : `dsw-hl-${t.kind}`,
        }));
      }}
      file={file}
    />
  );

  if (!split) {
    return <div style={{ display: 'flex', height: '100%', maxHeight: '100%', minHeight: 0, overflow: 'hidden', boxSizing: 'border-box', paddingBottom: 80 }}>
      <div style={{ flex: '1 1 0', minWidth: 0, overflow: 'auto' }}>
        <UnifiedCodeView rows={toUnifiedRows(model.rows, model.connectors, marks.newMarks, marks.oldMarks)} file={file} />
      </div>
      <DiffRuler marks={ruler} />
    </div>;
  }

  return <div style={{ display: 'flex', height: '100%', maxHeight: '100%', minHeight: 0, overflow: 'hidden', boxSizing: 'border-box', paddingBottom: 80 }}>
    <div style={{ flex: '1 1 0', minWidth: 0, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
      <div style={{ flex: '1 1 0', minHeight: 0, maxHeight: '100%', overflow: 'auto', boxSizing: 'border-box' }}>{splitView}</div>
    </div>
    <DiffRuler marks={ruler} />
  </div>;
}
