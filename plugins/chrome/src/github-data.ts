/**
 * Reuse the /hub pipeline on GitHub itself. GitHub's JSON supplies only file names and the two
 * revision SHAs; the diff comes from raw upstream files through our kernel and the shared row
 * model. The panel replaces the virtualised diff for review and can be reverted with one button.
 */
import type { CharMark, UnifiedRow } from "@diffs/diff-ui";

const PANEL_ID = "diffs-work-hub-panel";
const STYLE_ID = "diffs-work-hub-style";

const STYLE = `
#${PANEL_ID}{position:sticky;top:64px;z-index:9999;max-height:78vh;overflow:auto;background:#0d1117;color:#e6edf3;border:1px solid #30363d;border-radius:8px;margin:12px 0;box-shadow:0 12px 32px rgba(0,0,0,.65);font:12px/1.6 ui-monospace,SFMono-Regular,Menlo,Consolas,monospace}
#${PANEL_ID} header{position:sticky;top:0;display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 14px;background:#161b22;border-bottom:1px solid #30363d}
#${PANEL_ID} header b{font:600 13px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
#${PANEL_ID} button{cursor:pointer;border:1px solid #30363d;background:#21262d;color:#c9d1d9;border-radius:6px;padding:4px 10px;font:12px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
#${PANEL_ID} button:hover{border-color:#8b949e}
#${PANEL_ID} h2{margin:0;padding:8px 14px;background:#010409;border-bottom:1px solid #21262d;font:600 12px/1.5 ui-monospace,monospace;color:#8b949e}
#${PANEL_ID} .row{display:flex;white-space:pre-wrap;border-bottom:1px solid #161b22}
#${PANEL_ID} .row:hover{background:rgba(255,255,255,.03)}
#${PANEL_ID} .no{flex:0 0 48px;text-align:right;padding-right:8px;color:#6e7681;border-right:1px solid #21262d;user-select:none}
#${PANEL_ID} .txt{flex:1;min-width:0;padding:0 10px}
#${PANEL_ID} .note{flex:0 0 auto;padding:0 10px;color:#8b949e;font:11px/1.6 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
#${PANEL_ID} del{background:rgba(255,46,63,.25);text-decoration-color:rgba(255,46,63,.8);border-radius:2px}
#${PANEL_ID} ins{background:rgba(7,196,128,.28);border-radius:2px;text-decoration:none}`;

/** Where GitHub keeps the data: the embedded JSON script, fetched if React already removed it. */
async function embeddedJson(doc: Document): Promise<unknown> {
  const raw = doc.querySelector('script[data-target="react-app.embeddedData"]')?.textContent;
  if (raw) { try { return JSON.parse(raw); } catch { /* fall through */ } }
  const html = await fetch(location.href).then((r) => r.text()).catch(() => "");
  const match = html.match(/data-target="react-app\.embeddedData">([\s\S]*?)<\/script>/);
  if (!match) return null;
  try { return JSON.parse(match[1]); } catch { return null; }
}

/** Piece a line into plain / struck / tinted spans from character marks. */
function marked(cell: HTMLElement, text: string, marks: CharMark[] | undefined, kind: "ins" | "del"): void {
  if (!marks?.length) { cell.textContent = text; return; }
  const cuts = [...new Set([0, text.length, ...marks.flatMap((m) => [m.start, m.start + m.length])])]
    .filter((n) => n >= 0 && n <= text.length).sort((a, b) => a - b);
  for (let i = 0; i < cuts.length - 1; i += 1) {
    const start = cuts[i], end = cuts[i + 1];
    const chunk = text.slice(start, end);
    const hit = marks.find((m) => m.start === start && m.start + m.length === end);
    if (!hit) { cell.appendChild(document.createTextNode(chunk)); continue; }
    const span = document.createElement(kind === "del" ? "del" : "ins");
    span.textContent = chunk;
    cell.appendChild(span);
  }
}

function addRow(body: HTMLElement, row: UnifiedRow): void {
  const line = document.createElement("div");
  line.className = "row";
  const no = document.createElement("span");
  no.className = "no";
  no.textContent = row.line == null ? "" : String(row.line);
  const txt = document.createElement("span");
  txt.className = "txt";
  if (row.oldMarks?.length) {
    marked(txt, row.oldText ?? row.text, row.oldMarks, "del");
    marked(txt, row.text, row.marks, "ins");
  } else marked(txt, row.text, row.marks, "ins");
  line.append(no, txt);
  const label = row.annotation || row.movedFrom;
  if (label) {
    const note = document.createElement("span");
    note.className = "note";
    note.textContent = label;
    line.appendChild(note);
  }
  body.appendChild(line);
}

/** Replace GitHub's diff with our single-column view. Call again to revert. */
export async function renderHubPanel(doc: Document): Promise<number> {
  // Idempotent: GitHub re-renders rows as you scroll, which re-runs this pass. Removing the
  // panel here would toggle it out and back in forever (and fight the revert button).
  if (doc.getElementById(PANEL_ID)) return 0;
  const data = await embeddedJson(doc) as {
    payload?: { commitRoute?: { commit?: { oid: string; parents: string[] }; diffEntryData?: Array<{ path: string }> } };
  } | null;
  const parts = location.pathname.split("/").filter(Boolean);
  const owner = parts[0], repo = parts[1], kind = parts[2], ref = parts[3];
  if (!owner || !repo || !kind || !ref || !data) return 0;
  let parent: string | undefined, head: string | undefined;
  let paths: string[] = [];
  if (kind === "commit") {
    const route = data.payload?.commitRoute;
    parent = route?.commit?.parents?.[0];
    head = route?.commit?.oid ?? ref;
    paths = (route?.diffEntryData ?? []).map((e) => e.path);
  } else if (kind === "pull") {
    const meta = await fetch(`https://api.github.com/repos/${owner}/${repo}/pulls/${ref}`).then((r) => r.json()).catch(() => null);
    parent = meta?.base?.sha; head = meta?.head?.sha;
    const files = await fetch(`https://api.github.com/repos/${owner}/${repo}/pulls/${ref}/files?per_page=100`).then((r) => r.json()).catch(() => []);
    paths = (Array.isArray(files) ? files : []).map((f: { filename: string }) => f.filename);
  }
  if (!parent || !head || !paths.length) return 0;

  // GitHub's CSP blocks WebAssembly in the page; the background worker computes the rows with
  // the same engine and shared model as /hub, then hands back plain serialisable rows.
  const reply = await chrome.runtime.sendMessage({ type: "hub:rows", owner, repo, parent, head, paths }).catch(() => null);
  const files = (reply?.files ?? []) as Array<{ path: string; rows: UnifiedRow[] }>;
  if (!files.length) return 0;

  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement("style");
    style.id = STYLE_ID; style.textContent = STYLE;
    doc.head.appendChild(style);
  }
  const panel = doc.createElement("div");
  panel.id = PANEL_ID;
  const header = doc.createElement("header");
  const title = doc.createElement("b");
  title.textContent = `diffs.work · ${owner}/${repo} ${kind} ${ref.slice(0, 10)}`;
  const back = doc.createElement("button");
  back.textContent = "Revert GitHub diff";
  back.onclick = () => panel.remove();
  header.append(title, back);
  panel.appendChild(header);
  let rendered = 0;
  for (const { path: file, rows } of files) {
    if (!rows.length) continue;
    const section = doc.createElement("section");
    const h2 = doc.createElement("h2");
    h2.textContent = file;
    section.appendChild(h2);
    const body = doc.createElement("div");
    for (const row of rows) addRow(body, row);
    section.appendChild(body);
    panel.appendChild(section);
    rendered += rows.length;
  }
  (doc.querySelector("react-app") ?? doc.body).insertBefore(panel, (doc.querySelector("react-app") ?? doc.body).firstChild);
  return rendered;
}
