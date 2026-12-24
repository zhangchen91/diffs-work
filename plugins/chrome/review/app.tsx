/** Extension-owned review page: GitHub data in, the site's own DiffPane out. */
import * as React from "react";
import { createRoot } from "react-dom/client";
import { DiffPane, type SemDiffResult } from "@diffs/diff-ui";

type Entry = { path: string; sem: SemDiffResult | null; beforeText: string; afterText: string; added: number; deleted: number; binary?: boolean; error?: string };

const q = new URLSearchParams(location.search);
const owner = q.get("owner") ?? "", repo = q.get("repo") ?? "";
const kind = q.get("kind") ?? "commit", ref = q.get("ref") ?? "";

/** The Rust kernel is a flat JSON-in/JSON-out wasm binary; no wrapper needed. */
async function engine(): Promise<(req: Record<string, unknown>) => unknown> {
  const buf = await fetch(chrome.runtime.getURL("engine.wasm")).then((r) => r.arrayBuffer());
  const ex = (await WebAssembly.instantiate(buf, {})).instance.exports as {
    memory: WebAssembly.Memory; diffs_alloc(n: number): number;
    diffs_handle(p: number, n: number): number; diffs_box_len(p: number): number;
    diffs_free(p: number, n: number): void;
  };
  const enc = new TextEncoder(), dec = new TextDecoder();
  return (req) => {
    const input = enc.encode(JSON.stringify(req));
    const p = ex.diffs_alloc(input.length);
    new Uint8Array(ex.memory.buffer, p, input.length).set(input);
    const out = ex.diffs_handle(p, input.length);
    const len = ex.diffs_box_len(out);
    const text = dec.decode(new Uint8Array(ex.memory.buffer, out + 4, len));
    ex.diffs_free(out, len + 4); ex.diffs_free(p, input.length);
    return JSON.parse(text);
  };
}

async function get(url: string): Promise<string | null> {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(10000) });
    if (!r.ok) throw new Error(`fetch ${r.status}`);
    return await r.text();
  } catch (e) { throw new Error(`${String(e)} @ ${url}`); }
}

function decodeB64(s: string): string {
  const bytes = Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
}

/** Fetch a file blob at a ref: GitHub contents API (base64, reliable) with raw fallback. */
async function blob(owner: string, repo: string, sha: string, file: string): Promise<string | null> {
  try {
    const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${encodeURI(file)}?ref=${sha}`, {
      headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(10000),
    });
    if (r.ok) {
      const j = await r.json();
      if (j?.encoding === "base64" && typeof j.content === "string") return decodeB64(j.content);
    }
  } catch { /* fall through to raw */ }
  const r = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${sha}/${encodeURI(file)}`, { signal: AbortSignal.timeout(10000) });
  return r.ok ? r.text() : null;
}

function App(): React.ReactElement {
  const [entries, setEntries] = React.useState<Entry[]>([]);
  const [selected, setSelected] = React.useState(0);
  const [twoPane, setTwoPane] = React.useState(false);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    (async () => {
      try {
        const api = `https://api.github.com/repos/${owner}/${repo}/`;
        const metaUrl = kind === "pull" ? `${api}pulls/${ref}` : `${api}commits/${ref}`;
        const meta = JSON.parse(await get(metaUrl) ?? "{}");
        const parent: string = kind === "pull" ? meta.base?.sha : meta.parents?.[0]?.sha;
        const head: string = kind === "pull" ? meta.head?.sha : meta.oid ?? ref;
        const listUrl = kind === "pull" ? `${api}pulls/${ref}/files?per_page=100` : metaUrl;
        const list = JSON.parse(await get(listUrl) ?? "[]");
        // git diff shows every changed file, including binary and no-patch ones. Keep them all
        // (up to a sane cap) instead of dropping files without `patch` — a binary image or a
        // generated file is still a real change a reviewer needs to see.
        const files = (Array.isArray(list) ? list : list?.files ?? []).slice(0, 200);
        const call = await engine();
        // Fetch in parallel batches — sequential 2-per-file fetches made the panel look stuck.
        const out: Entry[] = new Array(files.length);
        const batchSize = 8;
        for (let start = 0; start < files.length; start += batchSize) {
          const batch = files.slice(start, start + batchSize);
          await Promise.all(batch.map(async (f: { filename: string; patch?: string; status?: string; additions?: number; deletions?: number }, j: number) => {
            const filename: string = f.filename;
            const idx = start + j;
            // GitHub omits `patch` for binary files and for very large files. Detect binary by
            // extension and show a placeholder row rather than silently skipping the change.
            const binary = !f.patch && /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|woff2?|ttf|eot|mp3|mp4|wasm)$/i.test(filename);
            if (binary) {
              out[idx] = { path: filename, sem: null, beforeText: "", afterText: "", added: f.additions ?? 0, deleted: f.deletions ?? 0, binary: true };
              return;
            }
            try {
              // Added/removed files have no blob on one side — treat it as empty so git-diff's
              // add/remove files still render instead of being dropped.
              const added = f.status === "added";
              const removed = f.status === "removed";
              const [beforeText, afterText] = await Promise.all([
                added ? Promise.resolve("") : blob(owner, repo, parent, filename),
                removed ? Promise.resolve("") : blob(owner, repo, head, filename),
              ]);
              if (beforeText == null || afterText == null) return;
              const sem = call({ cmd: "sem_diff", a: beforeText, b: afterText, filename }) as SemDiffResult;
              out[idx] = { path: filename, sem, beforeText, afterText, added: f.additions ?? 0, deleted: f.deletions ?? 0 };
            } catch (e) {
              // One unreachable raw file must not hide the rest of the diff.
              out[idx] = { path: filename, sem: null, beforeText: "", afterText: "", added: f.additions ?? 0, deleted: f.deletions ?? 0, error: String(e) };
            }
          }));
          setEntries(out.filter(Boolean));
        }
      } catch (e) { setError(String(e)); }
    })();
  }, []);
  const current = entries[selected];
  return (
    <div className="review">
      <aside className="tree">
        <header>{owner}/{repo} · {entries.length} files</header>
        {entries.map((e, i) => (
          <button key={e.path} className={i === selected ? "on" : ""} onClick={() => setSelected(i)} title={e.path}>{e.path}</button>
        ))}
      </aside>
      <main className="main">
        <div className="bar">
          <b>{current?.path ?? (error ? `Failed: ${error}` : "Loading GitHub diff…")}</b>
          <button onClick={() => setTwoPane(!twoPane)}>{twoPane ? "Single column" : "Two columns"}</button>
        </div>
        {current?.binary ? (
          <div className="binary-note">Binary file changed — git diff shows no line-level content for this file. (+{current.added} −{current.deleted})</div>
        ) : current?.error ? (
          <div className="binary-note">Could not load text for this file: {current.error}</div>
        ) : current?.sem ? (
          <DiffPane runId={selected} sem={current.sem} mode="unified" twoPane={twoPane}
            file={current.path} beforeText={current.beforeText} afterText={current.afterText} needsPaneFrame={false} />
        ) : null}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
