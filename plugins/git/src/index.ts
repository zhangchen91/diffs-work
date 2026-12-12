/**
 * git → diffs.work plugin source — pure terminal rendering, no browser, no server.
 *
 * Borrowed from omnidiff: git gives us two files, we run the same `compareFiles` contract and
 * render the result as ANSI text (semantic colours, markers, word-level segments, move hints).
 * Whatever the engine can produce is rendered; a browser is never opened.
 *
 * Two ways in, both ending at the same comparison:
 *   - difftool: git hands us $LOCAL / $REMOTE (two temp files) — 2 positional args.
 *   - external: GIT_EXTERNAL_DIFF's 7/9-arg protocol, for `git diff` / `git log -p`.
 */
import { existsSync } from "node:fs";
import path from "node:path";
import type { CompareResult } from "@diffs/diff-tool";
import { compareFiles } from "@diffs/diff-tool";
import { definePlugin, formatForTerminal } from "../../core/src/index.ts";
import type { ColorMode } from "../../core/src/render.ts";

export const manifest = definePlugin({
  id: "git",
  name: "Git terminal diff",
  host: "git",
  version: "0.3.0",
  description: "Render git diffs in the terminal with diffs.work's semantic detail (colours, moves, word-level). No browser.",
  commands: ["difftool", "external", "install", "uninstall", "config"],
  entry: "lib/bin.js",
});

export interface RenderOpts {
  emit?: "text" | "json";
  color?: ColorMode;
  context?: number;
  ast?: boolean;
  syntax?: boolean;
}

/** Render one (old, new) pair to stdout. No viewer, no spawn. */
export async function renderPair(oldFile: string, newFile: string, label?: string, opts: RenderOpts = {}): Promise<CompareResult> {
  for (const f of [oldFile, newFile]) {
    if (f !== "/dev/null" && !existsSync(f)) throw new Error(`cannot read ${f} — no such file`);
  }
  const r = await compareFiles({ old: oldFile, new: newFile, format: "json" });
  // git hands us temp blobs (git-blob-XXXX/<name>), which are useless to a human or agent. Use the
  // real repo path when git gives it (external protocol) or the basename (difftool).
  const display = label || path.basename(newFile === "/dev/null" ? oldFile : newFile);
  if (opts.emit === "json") {
    process.stdout.write(`${JSON.stringify(r, null, 2)}\n`);
  } else {
    process.stdout.write(`${formatForTerminal(r, { color: opts.color, context: opts.context, label: display, ast: opts.ast, syntax: opts.syntax })}\n`);
  }
  return r;
}

/**
 * The GIT_EXTERNAL_DIFF protocol: git calls the driver with 7 args
 *   path old-file old-hex old-mode new-file new-hex new-mode
 * (9 on rename/copy, the extra two are the new path and its hash).
 * We read only index 1 (old) and 4 (new); /dev/null means add/delete.
 *
 * Unlike git's own external diff, we must exit 0 even when there are differences — a non-zero
 * exit makes git abort a multi-file diff. Failures degrade to a one-line notice, never a crash.
 */
export async function runExternal(args: string[]): Promise<void> {
  if (args.length < 7) {
    process.stderr.write("usage: diffs-plugin-git external <path> <old> <old-hex> <old-mode> <new> <new-hex> <new-mode>\n");
    process.exitCode = 2;
    return;
  }
  const label = args[0];
  const oldFile = args[1];
  const newFile = args[4];
  try {
    await renderPair(oldFile, newFile, label);
  } catch (e) {
    // Never abort git's diff over one bad file.
    process.stderr.write(`diffs: could not diff ${label} — ${e instanceof Error ? e.message : String(e)}\n`);
  }
  process.exitCode = 0;
}

/** POSIX shell quoting: wrap in single quotes, escaping any embedded single quote. */
function shellQuote(s: string): string {
  return `'${s.replace(/'/g, `'\\''`)}'`;
}

/**
 * Commands that wire this plugin into git for a pure-terminal diff.
 * `diff.external` makes plain `git diff` use us; git difftool is configured too for `--tool=diffs`.
 * No --open anywhere: everything prints to the terminal.
 */
export function gitConfigCommands(bin: string): string[] {
  const difftool = `${bin} difftool "$LOCAL" "$REMOTE"`;
  const external = `${bin} external`;
  return [
    `git config --global diff.external ${shellQuote(external)}`,
    `git config --global difftool.diffs.cmd ${shellQuote(difftool)}`,
    "git config --global difftool.prompt false",
    "git config --global diff.tool diffs",
  ];
}

export function gitUnconfigCommands(): string[] {
  return [
    "git config --global --unset diff.external",
    "git config --global --unset difftool.diffs.cmd",
    "git config --global --unset difftool.diffs.prompt",
    "git config --global --unset diff.tool",
  ];
}
