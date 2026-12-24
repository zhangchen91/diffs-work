/**
 * /hub/<owner>/<repo>/commit/<sha> (or /pull/<n>) renders a GitHub diff through the exact same
 * engine and single-column viewer the rest of the site uses. Raw before/after files come from
 * GitHub at request time; nothing is uploaded from the visitor.
 */
import * as React from "react";
import { loadRustEngine } from "@diffs/engine-bundle";
import { DiffPane, type SemDiffResult } from "@diffs/diff-ui";

type FileDiff = {
  path: string;
  sem: SemDiffResult | null;
  beforeText: string;
  afterText: string;
  added: number;
  deleted: number;
  binary?: boolean;
  error?: string;
};

export default function HubPage({ defaultPath }: { defaultPath?: string } = {}): React.ReactElement {
  const [path, setPath] = React.useState(() => (defaultPath || window.location.hash.replace(/^#\/?hub\/?/, "").split("?")[0] || "zhangchen91/diffs-work/commit/8af725b561b4b3351b5eaa63bfe9867ee63b28cc"));
  React.useEffect(() => {
    const onHash = (): void => setPath(window.location.hash.replace(/^#\/?hub\/?/, "").split("?")[0]);
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const [owner, repo, kind, ref] = path.split("/");
  const [files, setFiles] = React.useState<FileDiff[] | null>(null);
  const [error, setError] = React.useState("");

  React.useEffect(() => {
    let cancelled = false;
    setFiles(null); setError("");
    (async () => {
      try {
        const api = `https://api.github.com/repos/${owner}/${repo}/`;
        const isPull = kind === "pull";
        const metaUrl = isPull ? `${api}pulls/${ref}` : `${api}commits/${ref}`;
        const metaResponse = await fetch(metaUrl, { headers: { Accept: "application/vnd.github+json" } });
        if (!metaResponse.ok) throw new Error(`GitHub ${metaResponse.status}`);
        const meta = await metaResponse.json();
        const parent = isPull ? meta.base?.sha : meta.parents?.[0]?.sha;
        const head = isPull ? meta.head?.sha : ref;
        const filesUrl = isPull ? `${api}pulls/${ref}/files?per_page=100` : `${api}commits/${ref}`;
        const filesResponse = await fetch(filesUrl, { headers: { Accept: "application/vnd.github+json" } });
        const list = await filesResponse.json();
        // git diff shows every changed file — including binary and no-patch ones. Keep them all
        // (up to a sane cap) instead of dropping files without `patch`: an image or a generated
        // file is still a real change a reviewer needs to see.
        const changed = (Array.isArray(list) ? list : list?.files ?? []).slice(0, 200);
        const engine = await loadRustEngine();
        if (!engine) throw new Error("engine unavailable");
        // raw.githubusercontent.com is intermittently slow/blocked; the GitHub contents API
        // returns the same blob as base64 and is far more reliable. Fall back to raw.
        const decodeB64 = (s: string): string => {
          const bytes = Uint8Array.from(atob(s.replace(/\s/g, "")), (c) => c.charCodeAt(0));
          return new TextDecoder().decode(bytes);
        };
        const raw = async (sha: string, file: string): Promise<string | null> => {
          try {
            const r = await fetch(`https://api.github.com/repos/${owner}/${repo}/contents/${encodeURI(file)}?ref=${sha}`, {
              headers: { Accept: "application/vnd.github+json" }, signal: AbortSignal.timeout(12000),
            });
            if (r.ok) {
              const j = await r.json();
              if (j?.encoding === "base64" && typeof j.content === "string") return decodeB64(j.content);
            }
          } catch { /* fall through to raw */ }
          const r = await fetch(`https://raw.githubusercontent.com/${owner}/${repo}/${sha}/${encodeURI(file)}`, { signal: AbortSignal.timeout(12000) });
          return r.ok ? r.text() : null;
        };
        const typed = changed as Array<{ filename: string; patch?: string; status?: string; additions?: number; deletions?: number }>;
        // Fetch files in parallel batches — one commit can touch dozens of files, and doing
        // 2 sequential raw fetches per file made the hub appear stuck for minutes.
        const out: FileDiff[] = new Array(typed.length);
        const batchSize = 8;
        for (let start = 0; start < typed.length; start += batchSize) {
          if (cancelled) return;
          const batch = typed.slice(start, start + batchSize);
          await Promise.all(batch.map(async (f, j) => {
            const filename = f.filename;
            const idx = start + j;
            const binary = !f.patch && /\.(png|jpe?g|gif|webp|ico|pdf|zip|gz|woff2?|ttf|eot|mp3|mp4|wasm)$/i.test(filename);
            if (binary) {
              out[idx] = { path: filename, sem: null, beforeText: "", afterText: "", added: f.additions ?? 0, deleted: f.deletions ?? 0, binary: true };
              return;
            }
            try {
              // A newly added file has no `before` blob in the parent; a removed one has no
              // `after` blob. Treat the missing side as empty so git-diff's add/remove files
              // still render, instead of silently dropping them.
              const added = f.status === "added";
              const removed = f.status === "removed";
              const [beforeText, afterText] = await Promise.all([
                added ? Promise.resolve("") : raw(parent, filename),
                removed ? Promise.resolve("") : raw(head, filename),
              ]);
              if (beforeText == null || afterText == null) return;
              const sem = engine.call({ cmd: "sem_diff", a: beforeText, b: afterText, filename }) as SemDiffResult;
              out[idx] = { path: filename, sem, beforeText, afterText, added: f.additions ?? 0, deleted: f.deletions ?? 0 };
            } catch (e) {
              // One unreachable raw file must not hide the rest of the diff.
              out[idx] = { path: filename, sem: null, beforeText: "", afterText: "", added: f.additions ?? 0, deleted: f.deletions ?? 0, error: e instanceof Error ? e.message : String(e) };
            }
          }));
          if (!cancelled) setFiles(out.filter(Boolean));
        }
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { cancelled = true; };
  }, [owner, repo, kind, ref]);

  const embedMode = window.location.hash.includes("embed=1");
  const embedStyle = (
    <style>{`.diffs-work-embed-code [data-testid="diff-pane-frame"]{height:auto!important;min-height:0!important}.diffs-work-embed-code [data-testid="diff-pane-frame"]>.flex>div{overflow:visible!important}`}</style>
  );
  const original = `https://github.com/${owner}/${repo}/${kind}/${ref}`;
  return (
    <>
      {embedStyle}
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      {embedMode ? null : <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="truncate text-xl font-semibold text-white">{owner}/{repo} · {kind} {ref?.slice(0, 12)}</h1>
          <p className="mt-1 text-[13px] text-slate-400">One column, inline marks — the same view as the terminal.</p>
        </div>
        <a className="shrink-0 rounded border border-line px-3 py-1.5 text-[12px] text-slate-300 hover:border-brand" href={original} target="_blank" rel="noreferrer">GitHub ↗</a>
      </div>}
      {error ? <p className="mt-6 text-sm text-red-400">Could not load diff: {error}</p> : null}
      {!files && !error ? <p className="mt-6 text-sm text-slate-500">Loading diff from GitHub…</p> : null}
      {files?.map((f, i) => (
        <section key={`${f.path}-${i}`} className={`mt-6 overflow-hidden rounded border border-line bg-panel/40 ${/\.(ts|tsx|js|jsx|py|rs|go|java|kt|rb|swift|cs|php|lua|md|csv)$/.test(f.path) ? "diffs-work-embed-code" : ""}`}>
          <header className="flex items-center justify-between border-b border-line px-3 py-2 text-[12px] text-slate-300">
            <span className="truncate font-mono">{f.path}</span>
            <span className="shrink-0 text-[11px] text-slate-500">+{f.added} −{f.deleted}</span>
          </header>
          {f.binary ? (
            <p className="px-3 py-6 text-[13px] text-slate-400">Binary file changed — git diff shows no line-level content for this file.</p>
          ) : f.error ? (
            <p className="px-3 py-6 text-[13px] text-amber-400/80">Could not load text for this file: {f.error}</p>
          ) : f.sem ? (
            <DiffPane
              runId={i}
              sem={f.sem}
              mode="unified"
              twoPane={false}
              file={f.path}
              beforeText={f.beforeText}
              afterText={f.afterText}
              needsPaneFrame={false}
            />
          ) : null}
        </section>
      ))}
    </div>
    </>
  );
}
