/**
 * GitHub commit pages ship the diff as JSON inside `react-app.embeddedData`. The DOM is
 * virtualised, so reading rows alone can miss most files. This renderer reads that payload and
 * rebuilds the same single-column view the terminal shows, with inline word marks.
 */
interface DiffLine {
  type: "HUNK" | "CONTEXT" | "DELETION" | "ADDITION";
  text: string;
  html?: string;
  left?: number | null;
  right?: number | null;
}
interface DiffEntry {
  path: string;
  diffLines: DiffLine[];
}

/** Read the embedded payload, if GitHub shipped one. */
export function readDiffEntries(doc: Document, captured?: string | null): DiffEntry[] {
  const script = doc.querySelector('script[data-target="react-app.embeddedData"]');
  const raw = captured ?? script?.textContent;
  if (!raw) return [];
  try {
    const data = JSON.parse(raw);
    const list = data?.payload?.commitRoute?.diffEntryData ?? [];
    return list.filter((e: DiffEntry) => Array.isArray(e.diffLines) && e.diffLines.length);
  } catch {
    return [];
  }
}

/** Character-level LCS, identical to the row painter's rules. */
function inlineChars(before: string, after: string): Array<{ text: string; op: "same" | "del" | "ins" }> {
  const a = Array.from(before), b = Array.from(after);
  const n = a.length, m = b.length;
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1)
    for (let j = m - 1; j >= 0; j -= 1)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Array<{ text: string; op: "same" | "del" | "ins" }> = [];
  const push = (op: "same" | "del" | "ins", ch: string) => {
    const last = out[out.length - 1];
    if (last && last.op === op) last.text += ch;
    else out.push({ text: ch, op });
  };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { push("same", a[i++]); j += 1; continue; }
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
  return out;
}

const STYLE = `
.diffs-work-data{position:sticky;top:64px;z-index:999;max-height:70vh;overflow:auto;box-shadow:0 8px 24px rgba(0,0,0,.6);max-width:100%;margin:12px 0;border:1px solid #30363d;border-radius:6px;overflow:hidden;background:#0d1117;color:#e6edf3;font:12px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
.diffs-work-data header{padding:8px 12px;background:#161b22;border-bottom:1px solid #30363d;font-weight:600}
.diffs-work-data table{border-collapse:collapse;width:100%}
.diffs-work-data td{padding:0 10px;white-space:pre-wrap;vertical-align:top}
.diffs-work-data .no{width:46px;color:#6e7681;text-align:right;border-right:1px solid #21262d;user-select:none}
.diffs-work-data .del{background:rgba(255,46,63,.25);text-decoration:line-through;text-decoration-color:rgba(255,46,63,.7);border-radius:2px}
.diffs-work-data .ins{background:rgba(7,196,128,.28);border-radius:2px}
.diffs-work-data .note{color:#8b949e;font:11px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;white-space:nowrap;margin-left:10px}
.diffs-work-data .del-row{background:rgba(255,46,63,.06)}
.diffs-work-data .ins-row{background:rgba(7,196,128,.06)}`;

/** Substitute the syntax-coloured HTML into our own cell, then apply word marks in place. */
function fillHtml(cell: HTMLElement, html: string | undefined, plain: string, parts: Array<{ text: string; op: "same" | "del" | "ins" }>): void {
  if (html) {
    try { cell.innerHTML = html.replace(/^[+\-]/, ""); } catch { cell.textContent = plain; }
  } else cell.textContent = plain;
  // Strip the marker span GitHub includes in its html, if present.
  cell.querySelector(".diff-text-marker")?.remove();
  const text = cell.textContent ?? "";
  const ins = new Set<number>();
  const dels = new Map<number, string>();
  let pos = 0;
  for (const p of parts) {
    if (p.op === "same") pos += p.text.length;
    else if (p.op === "ins") for (let k = 0; k < p.text.length; k += 1) ins.add(pos++);
    else dels.set(pos, (dels.get(pos) ?? "") + p.text);
  }
  const walker = doc.createTreeWalker(cell, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  const total = nodes.reduce((s, n) => s + n.data.length, 0);
  let offset = 0, tail = false;
  for (const node of nodes) {
    const len = node.data.length;
    const frag = doc.createDocumentFragment();
    let run = "", op: "same" | "ins" = "same";
    const flush = () => {
      if (!run) return;
      if (op === "ins") {
        const s = doc.createElement("span"); s.className = "ins"; s.textContent = run; frag.appendChild(s);
      } else frag.appendChild(doc.createTextNode(run));
      run = "";
    };
    for (let k = 0; k < len; k += 1) {
      const at = offset + k;
      const deleted = dels.get(at);
      if (deleted) {
        flush();
        const s = doc.createElement("span"); s.className = "del"; s.textContent = deleted; frag.appendChild(s);
      }
      const next = ins.has(at) ? "ins" : "same";
      if (next !== op) { flush(); op = next; }
      run += node.data[k];
    }
    flush();
    const endDel = dels.get(offset + len);
    if (endDel && !tail && offset + len === total) {
      tail = true;
      const s = doc.createElement("span"); s.className = "del"; s.textContent = endDel; frag.appendChild(s);
    }
    node.parentNode?.replaceChild(frag, node);
    offset += len;
  }
  if (!text) cell.textContent = plain;
}

let doc: Document;

/** Render every entry we have data for into one panel before GitHub's first diff table. */
export async function renderDataPanel(documentRef: Document, captured?: string | null): Promise<number> {
  doc = documentRef;
  let raw = captured ?? doc.querySelector('script[data-target="react-app.embeddedData"]')?.textContent ?? null;
  if (!raw) {
    try {
      const html = await fetch(location.href).then((r) => r.text());
      raw = html.match(/data-target="react-app\.embeddedData">([\s\S]*?)<\/script>/)?.[1] ?? null;
    } catch { /* offline or blocked: fall back to DOM rows only */ }
  }
  const entries = readDiffEntries(doc, raw);
  if (!entries.length) return 0;
  let style = doc.querySelector("style[data-diffs-work-data-style]");
  if (!style) {
    style = doc.createElement("style");
    style.setAttribute("data-diffs-work-data-style", "1");
    style.textContent = STYLE;
    doc.head.appendChild(style);
  }
  // Idempotent: a MutationObserver re-runs the annotation pass after our own DOM changes.
  // Recreating the panel would loop forever and hang the renderer.
  if (doc.querySelector(".diffs-work-data")) return entries.length;
  const panel = doc.createElement("div");
  panel.className = "diffs-work-data";
  for (const entry of entries) {
    const head = doc.createElement("header");
    head.textContent = entry.path;
    panel.appendChild(head);
    const table = doc.createElement("table");
    const pending: DiffLine[] = [];
    const flush = () => {
      const dels = pending.filter((l) => l.type === "DELETION");
      const adds = pending.filter((l) => l.type === "ADDITION");
      const width = Math.min(dels.length, adds.length);
      for (let i = 0; i < width; i += 1) {
        const before = dels[i].text.replace(/^-/, ""), after = adds[i].text.replace(/^\+/, "");
        const parts = inlineChars(before, after);
        const tr = doc.createElement("tr");
        const no = doc.createElement("td");
        no.className = "no";
        no.textContent = String(adds[i].right ?? dels[i].right ?? "");
        const cell = doc.createElement("td");
        fillHtml(cell, adds[i].html, after, parts);
        const note = doc.createElement("span");
        note.className = "note";
        const ta = before.trim().split(/\s+/), tb = after.trim().split(/\s+/);
        let label = "";
        if (before.trim() === after.trim()) label = "moved";
        else if (ta.length === tb.length) {
          const diff = ta.map((t, i) => (t === tb[i] ? null : [t, tb[i]] as const)).filter(Boolean);
          if (diff.length === 1) {
            const [x, y] = diff[0]!;
            if (/^[A-Za-z_$][\w$]*$/.test(x) && /^[A-Za-z_$][\w$]*$/.test(y)) label = "renamed";
          }
        }
        note.textContent = label;
        cell.appendChild(note);
        tr.append(no, cell);
        table.appendChild(tr);
      }
      for (const l of dels.slice(width)) {
        const tr = doc.createElement("tr"); tr.className = "del-row";
        const no = doc.createElement("td"); no.className = "no"; no.textContent = String(l.left ?? "");
        const cell = doc.createElement("td"); cell.textContent = l.text.replace(/^-/, "");
        tr.append(no, cell); table.appendChild(tr);
      }
      for (const l of adds.slice(width)) {
        const tr = doc.createElement("tr"); tr.className = "ins-row";
        const no = doc.createElement("td"); no.className = "no"; no.textContent = String(l.right ?? "");
        const cell = doc.createElement("td"); cell.textContent = l.text.replace(/^\+/, "");
        tr.append(no, cell); table.appendChild(tr);
      }
      pending.length = 0;
    };
    for (const line of entry.diffLines) {
      if (line.type === "HUNK") { flush(); continue; }
      if (line.type === "DELETION" || line.type === "ADDITION") pending.push(line);
      else {
        flush();
        const tr = doc.createElement("tr");
        const no = doc.createElement("td"); no.className = "no"; no.textContent = String(line.right ?? "");
        const cell = doc.createElement("td"); cell.textContent = line.text.replace(/^ /, "");
        tr.append(no, cell); table.appendChild(tr);
      }
    }
    flush();
    panel.appendChild(table);
  }
  // Put the single-column view at the top of the commit, not after GitHub's virtualised
  // file list (which starts hundreds of thousands of pixels down the page).
  const anchor = doc.querySelector("react-app") ?? doc.querySelector("main") ?? doc.body;
  anchor.insertBefore(panel, anchor.firstChild);
  return entries.length;
}
