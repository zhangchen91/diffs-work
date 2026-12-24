/**
 * Diffing the files a text viewer cannot read.
 *
 * `.docx`, `.xlsx`, `.pptx` and `.pdf` are the formats this repository's engine
 * already renders — the website and the browser viewer diff them cell by cell,
 * slide by slide, paragraph by paragraph. DiffCode has nothing for any of them
 * (it is a text and Markdown viewer), so a review client with this pane can
 * answer "what changed in the contract" for the documents a legal review
 * actually turns on.
 *
 * The file pair arrives as bytes; `runComparison` is the engine's own router and
 * picks the reader for the family, so this file adds no format knowledge of its
 * own.
 */
import * as React from "react";
import { DiffPane, runComparison, familyOf, FORMATS } from "@diffs/diff-ui";
import { loadRustEngine, toBase64 } from "@diffs/engine-bundle";
import { compareXlsx, type WorkbookDiff } from "@diffs/core-xlsx";
import { rustSheetToWorkbook, type RustSheetDiff } from "@diffs/diff-ui";

/** The families this pane handles; everything else is a text diff. */
export const DOCUMENT_FAMILIES = new Set(["docx", "xlsx", "pptx", "pdf"]);

export function isDocument(path: string): boolean {
  const family = familyOf(path);
  return !!family && DOCUMENT_FAMILIES.has(family);
}

/** The label the app shows for a family (`Word`, `Excel`, …). */
export function familyLabel(path: string): string {
  const family = familyOf(path);
  const meta = family ? FORMATS.find((f) => f.id === family) : undefined;
  return meta ? meta.id : "file";
}

function decode(b64: string): ArrayBuffer {
  if (!b64) return new ArrayBuffer(0);
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

export function DocumentDiff({
  path,
  oldBase64,
  newBase64,
}: {
  path: string;
  oldBase64: string;
  newBase64: string;
}): React.ReactElement {
  const [result, setResult] = React.useState<Awaited<ReturnType<typeof runComparison>> | null>(null);
  const [sheet, setSheet] = React.useState<WorkbookDiff | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let cancelled = false;
    setResult(null);
    setSheet(null);
    setError(null);
    const family = familyOf(path) ?? "file";
    void (async () => {
      try {
        // Every document lane runs in the WASM kernel; without it the router
        // reports `kernelMissing` and draws nothing.
        let engine = null;
        try {
          engine = await loadRustEngine();
        } catch {
          /* reported below as the missing-kernel case */
        }
        // The sheet lane runs *before* the shared runner and never reaches it:
        // asking the kernel for cells after the runner used the same instance
        // blanks the page without an error. The kernel is tried first, then the
        // TypeScript reader.
        if (family === "xlsx") {
          const a64 = oldBase64, b64v = newBase64;
          let shown = false;
          if (engine) {
            try {
              const r = engine.call<RustSheetDiff>({ cmd: "sheet_diff", a: a64, b: b64v });
              if (r?.sheets?.length) {
                if (!cancelled) setSheet(rustSheetToWorkbook(r));
                shown = true;
              }
            } catch {
              /* fall through to the reader */
            }
          }
          if (!shown) {
            try {
              const { diff } = compareXlsx(
                new Uint8Array(decode(a64)),
                new Uint8Array(decode(b64v)),
              );
              if (!cancelled) setSheet(diff);
            } catch {
              /* the empty state says so */
            }
          }
          return;
        }
        const out = await runComparison(
          {
            old: { name: path, bytes: decode(oldBase64) },
            new: { name: path, bytes: decode(newBase64) },
            family,
            name: path,
          },
          engine,
        );
        if (!cancelled) {
          setResult(out);
          void import("@tauri-apps/api/core")
            .then((m) =>
              m.invoke("ui_log", {
                line: `doc ${path}: lane=${String(out.lane)} sheet=${!!out.sheet} opc=${!!out.opc} pdf=${!!out.pdf} sem=${!!out.sem} text=${!!out.text}`,
              }),
            )
            .catch(() => {});
        }
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [path, oldBase64, newBase64]);

  if (error) {
    return <p className="empty center">无法解析这个文档：{error}</p>;
  }
  if (sheet) {
    return (
      <div className="doc-diff">
        <DiffPane
          runId={1}
          mode="semantic"
          twoPane={true}
          needsPaneFrame={true}
          file={path}
          xlsx={{ diff: sheet }}
          oldBytes={decode(oldBase64)}
          newBytes={decode(newBase64)}
        />
      </div>
    );
  }
  if (!result) {
    return <p className="empty center">解析文档中…</p>;
  }

  return (
    <div className="doc-diff">
      <DiffPane
        runId={1}
        mode="semantic"
        twoPane={true}
        needsPaneFrame={true}
        file={path}
        result={result.text}
        sem={result.sem ?? null}
        xlsx={result.sheet ? { diff: result.sheet } : null}
        pdf={result.pdf ?? null}
        opc={result.opc ?? null}
        isDocx={path.toLowerCase().endsWith(".docx")}
        oldBytes={decode(oldBase64)}
        newBytes={decode(newBase64)}
      />
    </div>
  );
}
