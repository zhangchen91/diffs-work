/**
 * diffs.work plugin core — the small shared layer every integration plugin imports.
 *
 * There is no dynamic plugin loader in diffs.work (and there shouldn't be: the comparison is one
 * contract, `compareFiles` → `portable@1`). A "plugin" here is a thin CLI that wires one host's
 * diff into that contract. This module holds the parts every such host needs, so a new plugin is
 * a host-specific adapter plus a few lines of config — not a second diff implementation.
 *
 * It also settles the debt recorded in docs/agent-integrations.md: the display layer used to be
 * rewritten per surface (DSH card, Claude terminal). `formatForSurface` is that layer in one place.
 */
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";
import type { CompareResult } from "@diffs/diff-tool";
import { LOCAL_DEFAULT_PORT } from "@diffs/shared";
import { renderCompact, renderTerminal, type ColorMode } from "./render.ts";

export { renderTerminal, renderCompact, type ColorMode } from "./render.ts";

export interface PluginManifest {
  id: string;
  name: string;
  host: string;
  version: string;
  description: string;
  /** Commands the plugin's bin exposes. */
  commands: string[];
  /** Relpath to the built entry, from the plugin directory. */
  entry: string;
}

export function definePlugin(m: PluginManifest): PluginManifest {
  return m;
}

export type Surface = "terminal" | "hook" | "card";

/**
 * One comparison rendered for one host. Same result, same words — only the envelope differs:
 * a card wants one line, a terminal wants the changed rows, a hook wants fewer rows so it does
 * not flood the conversation after every edit.
 */
export function formatForSurface(r: CompareResult, surface: Surface): string {
  if (surface === "card") return renderCompact(r);
  // Hooks print into a conversation: keep it shorter than a full terminal render.
  return renderTerminal(r, surface === "hook" ? { maxLines: 40 } : {});
}

/**
 * Rich terminal render with explicit colour control. The git plugin calls this for a true
 * "web-like" headless diff; `formatForSurface` above stays for existing hook/card callers.
 */
export function formatForTerminal(r: CompareResult, opts: { color?: ColorMode; context?: number; maxLines?: number } = {}): string {
  return renderTerminal(r, opts);
}

/** Read the host payload from stdin exactly once. */
export function readPayload(): string {
  return readFileSync(0, "utf8");
}

export function firstString(args: Record<string, unknown>, keys: string[]): string | null {
  for (const k of keys) {
    const v = args[k];
    if (typeof v === "string" && v) return v;
  }
  return null;
}

/** Tools that change a file, and where each keeps the path it changed. */
export const EDIT_TOOLS: Record<string, { pathKeys: string[] }> = {
  Edit: { pathKeys: ["file_path", "path"] },
  MultiEdit: { pathKeys: ["file_path", "path"] },
  Write: { pathKeys: ["file_path", "path"] },
  NotebookEdit: { pathKeys: ["notebook_path", "path"] },
};

/**
 * Snapshot name: base64url of the absolute path, with the ORIGINAL extension kept. The engine
 * picks a document family from the name — a `.txt` copy of a `.docx` diffed zip bytes.
 */
export function snapshotPath(cwd: string, file: string): string {
  const suffix = path.extname(file) || ".bin";
  return path.join(tmpdir(), "diffs-claude", `${Buffer.from(path.resolve(cwd, file)).toString("base64url")}${suffix}`);
}

/** PreToolUse: remember the before-image of the file an edit is about to change. */
export function captureBefore(payload: {
  cwd?: string;
  tool_name?: string;
  tool_input?: Record<string, unknown>;
}): void {
  if (!payload.tool_name || !EDIT_TOOLS[payload.tool_name]) return;
  const file = firstString(payload.tool_input ?? {}, EDIT_TOOLS[payload.tool_name].pathKeys);
  if (!file) return;
  const cwd = payload.cwd || process.cwd();
  const abs = path.resolve(cwd, file);
  const snap = snapshotPath(cwd, file);
  try {
    mkdirSync(path.dirname(snap), { recursive: true });
    if (existsSync(abs)) copyFileSync(abs, snap);
  } catch {
    // A new file has no before-image; the post hook then stays quiet rather than lying.
  }
}

function resolveCliBin(): string {
  const override = process.env.DIFFS_CLI;
  if (override) return path.resolve(override);
  const here = path.dirname(fileURLToPath(import.meta.url));
  return path.resolve(here, "../../apps/cli/lib/bin.js");
}

function openBrowser(url: string): void {
  const cmd = process.platform === "darwin" ? "open" : process.platform === "win32" ? "cmd" : "xdg-open";
  const args = process.platform === "win32" ? ["/c", "start", "", url] : [url];
  try {
    spawn(cmd, args, { stdio: "ignore", detached: true }).unref();
  } catch {
    /* headless: the URL was already printed */
  }
}

/**
 * Put a pair into the running local viewer and open it. `git difftool` calls us cold, so start
 * the viewer if needed. POST /api/pair (not /api/open): the viewer reads /api/pair/:id to fill
 * its two panes; /api/open only records an inbox entry.
 */
export async function openInViewer(oldFile: string, newFile: string): Promise<string> {
  const base = `http://127.0.0.1:${process.env.DIFFS_PORT || LOCAL_DEFAULT_PORT}`;
  const alive = async () => {
    try {
      const r = await fetch(`${base}/api/health`, { signal: AbortSignal.timeout(700) });
      return r.ok;
    } catch {
      return false;
    }
  };
  if (!(await alive())) {
    const child = spawn(process.execPath, [resolveCliBin(), "local", "--no-open"], {
      detached: true,
      stdio: "ignore",
    });
    child.unref();
    for (let i = 0; i < 40 && !(await alive()); i += 1) {
      await new Promise((r) => setTimeout(r, 250));
    }
    if (!(await alive())) throw new Error(`could not start the viewer on ${base}; run "diffs local"`);
  }
  const asBase64 = async (f: string) => (await import("node:fs/promises")).readFile(f).then((b) => b.toString("base64"));
  const r = await fetch(`${base}/api/pair`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      oldBase64: await asBase64(oldFile),
      oldName: path.basename(oldFile),
      newBase64: await asBase64(newFile),
      newName: path.basename(newFile),
    }),
  });
  if (!r.ok) throw new Error(`the viewer refused the pair (HTTP ${r.status})`);
  const { url } = (await r.json()) as { url: string };
  const target = `${base}${url}`;
  console.log(`diffs.work → ${target}`);
  openBrowser(target);
  return target;
}

/** Remove a disposable temp copy; never let cleanup break a hook. */
export function discard(file: string): void {
  try {
    rmSync(file, { force: true });
  } catch {
    /* disposable */
  }
}
