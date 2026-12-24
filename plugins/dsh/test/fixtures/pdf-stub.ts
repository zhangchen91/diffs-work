/** Stub used only by tests: a minimal website PdfDiff so the PDF branch can be asserted. */
export async function diffPdf(): Promise<any> {
  return {
    rows: [{ page: 1, kind: 'added', text: 'stub', old: '', new: 'stub', boxes: [] }],
    added: 1, removed: 0, changed: 0, moved: 0, pages: 1, oldPages: 1, newPages: 1,
    emptyPages: [], summary: 'stub',
  };
}
