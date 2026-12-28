/** Extension-owned review page: GitHub data in, the site's own DiffPane out. */
import * as React from "react";
import { createRoot } from "react-dom/client";
import { DiffPane, type SemDiffResult } from "@diffs/diff-ui";

type Entry = { path: string; sem: SemDiffResult; beforeText: string; afterText: string; added: number; deleted: number };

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
        const files = (Array.isArray(list) ? list : list?.files ?? []).filter((f: { patch?: string }) => f.patch).slice(0, 2);
        const call = await engine();
        const out: Entry[] = [];
        for (const f of files) {
          const [beforeText, afterText] = await Promise.all([
            get(`https://raw.githubusercontent.com/${owner}/${repo}/${parent}/${f.filename}`),
            get(`https://raw.githubusercontent.com/${owner}/${repo}/${head}/${f.filename}`),
          ]);
          if (beforeText == null || afterText == null) continue;
          const sem = call({ cmd: "sem_diff", a: beforeText, b: afterText, filename: f.filename }) as SemDiffResult;
          out.push({ path: f.filename, sem, beforeText, afterText, added: f.additions ?? 0, deleted: f.deletions ?? 0 });
        }
        setEntries(out);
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
        {current ? (
          <DiffPane runId={selected} sem={current.sem} mode="unified" twoPane={twoPane}
            file={current.path} beforeText={current.beforeText} afterText={current.afterText} needsPaneFrame={false} />
        ) : null}
      </main>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
