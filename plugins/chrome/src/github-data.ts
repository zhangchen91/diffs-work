/**
 * On a GitHub commit/PR page, show our site's /hub view of the same diff in a revertible panel.
 * The iframe is the exact page the site renders — no second renderer, no styling drift, so the
 * pixels match /hub by construction. GitHub's own DOM is left untouched.
 */
const PANEL_ID = "diffs-work-hub-panel";
const STYLE_ID = "diffs-work-hub-style";
let dismissed = false;

const STYLE = `
#${PANEL_ID}{position:fixed;top:64px;left:0;right:0;bottom:0;z-index:9999;margin:0;border:0;border-radius:0;overflow:hidden;background:#0d1117;box-shadow:0 12px 32px rgba(0,0,0,.65)}
#${PANEL_ID} header{display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:#161b22;border-bottom:1px solid #30363d;font:600 12px/1.4 -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif;color:#c9d1d9}
#${PANEL_ID} button{cursor:pointer;border:1px solid #30363d;background:#21262d;color:#c9d1d9;border-radius:6px;padding:4px 10px;font:12px -apple-system,BlinkMacSystemFont,"Segoe UI",sans-serif}
#${PANEL_ID} iframe{display:block;width:100%;height:calc(100% - 45px);border:0;background:#0d1117}`;

/** Add a revertible panel showing /hub for the GitHub page we are on. */
export function renderHubPanel(doc: Document): number {
  if (dismissed || doc.getElementById(PANEL_ID)) return 0;
  const parts = location.pathname.split("/").filter(Boolean);
  const [owner, repo, kind, ref] = parts;
  if (!owner || !repo || !kind || !ref || (kind !== "commit" && kind !== "pull")) return 0;
  if (!doc.getElementById(STYLE_ID)) {
    const style = doc.createElement("style");
    style.id = STYLE_ID;
    style.textContent = STYLE;
    doc.head.appendChild(style);
  }
  const panel = doc.createElement("div");
  panel.id = PANEL_ID;
  const header = doc.createElement("header");
  const title = doc.createElement("span");
  title.textContent = `diffs.work · ${owner}/${repo} ${kind} ${ref.slice(0, 10)}`;
  const back = doc.createElement("button");
  back.textContent = "Revert GitHub diff";
  back.onclick = () => { dismissed = true; panel.remove(); };
  header.append(title, back);
  const frame = doc.createElement("iframe");
  const params = new URLSearchParams({ owner, repo, kind, ref });
  frame.src = `${chrome.runtime.getURL("review/index.html")}?${params}`;
  frame.title = "diffs.work single-column diff";
  panel.append(header, frame);
  (doc.querySelector("react-app") ?? doc.body).insertBefore(panel, (doc.querySelector("react-app") ?? doc.body).firstChild);
  panel.scrollIntoView({ block: "start" });
  return 1;
}
