/**
 * /hub/<owner>/<repo>/commit/<sha> (or /pull/<n>) renders a GitHub diff as one column, the same
 * shape the terminal produces: deleted characters struck, added ones tinted, and operation notes.
 * The data comes from GitHub's public API at request time — nothing is uploaded from the visitor.
 */
import * as React from "react";

type Segment = { text: string; op: "same" | "del" | "ins" };
type Row = { oldNo: number | null; newNo: number | null; segs: Segment[]; note: string; kind: "context" | "edit" };
type FileDiff = { path: string; rows: Row[]; added: number; deleted: number };

function inline(before: string, after: string): Segment[] {
  const a = [...before], b = [...after];
  const n = a.length, m = b.length;
  const dp: Uint16Array[] = Array.from({ length: n + 1 }, () => new Uint16Array(m + 1));
  for (let i = n - 1; i >= 0; i -= 1)
    for (let j = m - 1; j >= 0; j -= 1)
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const out: Segment[] = [];
  const push = (op: Segment["op"], ch: string) => {
    const last = out[out.length - 1];
    if (last && last.op === op) last.text += ch; else out.push({ text: ch, op });
  };
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { push("same", a[i++]); j += 1; continue; }
    if (/[0-9]/.test(a[i]) && /[0-9]/.test(b[j])) {
      let x = "", y = "";
      while (i < n && /[0-9]/.test(a[i])) x += a[i++];
      while (j < m && /[0-9]/.test(b[j])) y += b[j++];
      push("del", x); push("ins", y); continue;
    }
    if (dp[i + 1][j] >= dp[i][j + 1]) push("del", a[i++]); else push("ins", b[j++]);
  }
  while (i < n) push("del", a[i++]);
  while (j < m) push("ins", b[j++]);
  return out;
}

function noteFor(before: string, after: string): string {
  if (before.trim() === after.trim()) return "moved";
  const decl = (t: string) => t.match(/(?:function|def|fn|func)\s+([A-Za-z_$][\w$]*)/)?.[1] ?? null;
  const a = decl(before), b = decl(after);
  if (a && b && a !== b) return "renamed";
  if (!a && b) return "extracted";
  if (a && !b) return "inlined";
  const ta = before.trim().split(/\s+/), tb = after.trim().split(/\s+/);
  if (ta.length === tb.length) {
    const d = ta.map((t, k) => (t === tb[k] ? null : [t, tb[k]] as const)).filter(Boolean);
    if (d.length === 1) {
      const [x, y] = d[0]!;
      if (/^[A-Za-z_$][\w$]*$/.test(x) && /^[A-Za-z_$][\w$]*$/.test(y)) return "renamed";
    }
  }
  return "";
}

/** Turn a unified patch into rows, pairing adjacent -/+ lines into one inline edit. */
function parsePatch(patch: string): FileDiff {
  const rows: Row[] = [];
  let oldNo = 0, newNo = 0, added = 0, deleted = 0;
  const pending: Array<{ text: string; oldNo: number }> = [];
  const flush = () => {
    const dels = pending.filter((l) => l.text !== null);
    const width = dels.length;
    for (const d of dels) {
      // The matching addition follows the deletions in the same hunk; pair by order.
      const pair = pendingAdds.shift();
      if (pair) {
        const before = d.text, after = pair.text;
        rows.push({ oldNo: d.oldNo, newNo: pair.newNo, segs: inline(before, after), note: noteFor(before, after), kind: "edit" });
        added++; deleted++;
      } else {
        rows.push({ oldNo: d.oldNo, newNo: null, segs: [{ text: d.text, op: "del" }], note: "", kind: "edit" });
        deleted++;
      }
    }
    pending.length = 0;
  };
  let pendingAdds: Array<{ text: string; newNo: number }> = [];
  for (const line of patch.split("\n")) {
    if (line.startsWith("@@")) {
      flush();
      const m = line.match(/@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@/);
      if (m) { oldNo = Number(m[1]) - 1; newNo = Number(m[2]) - 1; }
      continue;
    }
    if (line.startsWith("---") || line.startsWith("+++")) continue;
    if (line.startsWith("-")) { oldNo++; pending.push({ text: line.slice(1), oldNo }); }
    else if (line.startsWith("+")) { newNo++; pendingAdds.push({ text: line.slice(1), newNo }); }
    else if (line.startsWith(" ")) {
      flush(); oldNo++; newNo++;
      rows.push({ oldNo, newNo, segs: [{ text: line.slice(1), op: "same" }], note: "", kind: "context" });
    }
  }
  flush();
  return { path: "", rows, added, deleted };
}

export default function HubPage(): React.ReactElement {
  const [path, setPath] = React.useState(() => window.location.hash.replace(/^#\/?hub\/?/, "").split("?")[0]);
  React.useEffect(() => {
    const onHash = (): void => setPath(window.location.hash.replace(/^#\/?hub\/?/, "").split("?")[0]);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const [owner, repo, kind, ref] = path.split("/");
  const [files, setFiles] = React.useState<FileDiff[] | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    setFiles(null); setError("");
    const url = kind === "pull"
      ? `https://api.github.com/repos/${owner}/${repo}/pulls/${ref}/files?per_page=100`
      : `https://api.github.com/repos/${owner}/${repo}/commits/${ref}`;
    fetch(url, { headers: { Accept: "application/vnd.github+json" } })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`GitHub ${r.status}`))))
      .then((data) => {
        const list = kind === "pull" ? data : data?.files ?? [];
        setFiles(list.filter((f: { patch?: string }) => f.patch).map((f: { filename: string; patch: string; additions?: number; deletions?: number }) => {
          const d = parsePatch(f.patch);
          return { ...d, path: f.filename, added: f.additions ?? d.added, deleted: f.deletions ?? d.deleted };
        }));
      })
      .catch((e: Error) => setError(e.message));
  }, [owner, repo, kind, ref]);

  const original = `https://github.com/${owner}/${repo}/${kind}/${ref}`;
  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold text-white">{owner}/{repo} · {kind} {ref?.slice(0, 12)}</h1>
          <p className="mt-1 text-[13px] text-slate-400">One column, inline marks — the same view as the terminal.</p>
        </div>
        <a className="shrink-0 rounded border border-line px-3 py-1.5 text-[12px] text-slate-300 hover:border-brand" href={original} target="_blank" rel="noreferrer">GitHub ↗</a>
      </div>
      {error ? <p className="mt-6 text-sm text-red-400">Could not load diff: {error}</p> : null}
      {!files && !error ? <p className="mt-6 text-sm text-slate-500">Loading diff from GitHub…</p> : null}
      {files?.map((f, i) => (
        <section key={`${f.path}-${i}`} className="mt-6 overflow-hidden rounded border border-line bg-panel/40 font-mono text-[12px]">
          <header className="flex items-center justify-between border-b border-line px-3 py-2 text-slate-300">
            <span className="truncate">{f.path}</span>
            <span className="shrink-0 text-[11px] text-slate-500">+{f.added} −{f.deleted}</span>
          </header>
          <div>
            {f.rows.map((r, k) => (
              <div key={k} className="flex whitespace-pre-wrap border-b border-line/30 last:border-0 hover:bg-white/[0.02]">
                <span className="w-12 shrink-0 select-none border-r border-line/40 pr-2 text-right text-slate-600">{r.newNo ?? r.oldNo ?? ""}</span>
                <span className="min-w-0 flex-1 px-2">
                  {r.segs.map((s, j) => s.op === "del"
                    ? <del key={j} className="rounded-sm bg-red-500/25 text-red-300/90 decoration-red-400/80">{s.text}</del>
                    : s.op === "ins"
                      ? <ins key={j} className="rounded-sm bg-emerald-500/25 text-emerald-300">{s.text}</ins>
                      : <React.Fragment key={j}>{s.text}</React.Fragment>)}
                </span>
                {r.note ? <span className="shrink-0 px-2 text-[11px] text-slate-500">{r.note}</span> : null}
              </div>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
