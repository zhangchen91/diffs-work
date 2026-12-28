/**
 * Standalone comparison page for case 1 (sem-jiff 01-code.ts).
 *
 * This page exists so the rendering can be compared side-by-side with sem-jiff at
 * http://localhost:63334/ without the noise of the full studio UI (sample bar, toolbar, etc.).
 * It loads the same before/after files as the TypeScript sample in the main compare page.
 */
import * as React from "react";
import { DiffPane } from "../../../../packages/diff-ui/src/views/diff-pane";
import type { SemDiffResult } from "../../../../packages/diff-ui/src/views/semantic-view";

async function loadText(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Failed to load ${url}: ${res.status}`);
  return res.text();
}

async function loadEngine() {
  const eng = await import("../../../../packages/engine-bundle/src/rules-core");
  return eng.loadRustEngine();
}

export default function Case1Page(): React.ReactElement {
  const [sem, setSem] = React.useState<SemDiffResult | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [beforeText, setBeforeText] = React.useState("");
  const [afterText, setAfterText] = React.useState("");
  const [fileName, setFileName] = React.useState("01-code.ts");
  const [single, setSingle] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        // Optional ?b=/&a=/&f= lets any sample pair be inspected on this standalone page;
        // the defaults keep the case1 baseline comparison intact.
        const q = new URLSearchParams(window.location.search);
        const beforeUrl = q.get("b") ?? "/examples/allops/code/typescript.before.ts";
        const afterUrl = q.get("a") ?? "/examples/allops/code/typescript.after.ts";
        const file = q.get("f") ?? "01-code.ts";
        const [oldCode, newCode, engine] = await Promise.all([
          loadText(beforeUrl),
          loadText(afterUrl),
          loadEngine(),
        ]);
        if (cancelled) return;
        setFileName(file);
        setSingle(q.get("single") === "1");
        setBeforeText(oldCode);
        setAfterText(newCode);
        if (!engine) throw new Error("engine failed to load");
        const result = engine.call({ cmd: "sem_diff", a: oldCode, b: newCode, filename: file });
        setSem(result as SemDiffResult);
      } catch (e) {
        if (!cancelled) setError(e instanceof Error ? e.message : String(e));
      }
    })();
    return () => { cancelled = true; };
  }, []);

  if (error) return <div className="p-8 text-red-400">Error: {error}</div>;
  if (!sem) return <div className="p-8 text-slate-500">Loading kernel…</div>;

  return (
    <div className="min-h-screen bg-slate-950 p-4">
      <h1 className="mb-2 text-lg font-semibold text-slate-200">
        {fileName} — diffs.work vs sem-jiff
      </h1>
      <p className="mb-4 text-sm text-slate-500">
        Compare with{" "}
        <a href="http://localhost:63334/" target="_blank" rel="noreferrer" className="text-sky-400 underline">
          sem-jiff at localhost:63334
        </a>
      </p>
      <div className="rounded-lg border border-line bg-panel/40">
        <DiffPane
          runId={1}
          sem={sem}
          mode="unified"
          twoPane={!single}
          file={fileName}
          beforeText={beforeText}
          afterText={afterText}
          needsPaneFrame={false}
        />
      </div>
    </div>
  );
}
