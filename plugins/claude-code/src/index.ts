/**
 * Claude Code → diffs.work plugin source.
 *
 * Claude Code has one extension point: hooks (no UI slot to register a card). So this plugin is
 * the hook pair plus the MCP tool declaration. Both call the same compareFiles contract; the
 * terminal output comes from the shared formatForSurface, not a second renderer.
 *
 *   - hook:claude-pre   PreToolUse:  snapshot the file before an edit
 *   - hook:claude-post  PostToolUse: compare snapshot vs current, print in the terminal
 *   - mcp               MCP stdio server exposing diff_compare (delegates to the CLI's server)
 */
import { existsSync } from "node:fs";
import { copyFileSync } from "node:fs";
import path from "node:path";
import { compareFiles } from "@diffs/diff-tool";
import {
  EDIT_TOOLS,
  captureBefore,
  definePlugin,
  discard,
  firstString,
  formatForTerminal,
  readPayload,
  snapshotPath,
} from "../../core/src/index.ts";

export const manifest = definePlugin({
  id: "claude-code",
  name: "Claude Code hooks + MCP",
  host: "claude-code",
  version: "0.2.0",
  description: "See each Claude Code edit as a diffs.work comparison, in the terminal; diff_compare via MCP.",
  commands: ["hook:claude-pre", "hook:claude-post", "mcp", "config", "install", "uninstall"],
  entry: "lib/bin.js",
});

export function runSnapshot(): void {
  try {
    captureBefore(JSON.parse(readPayload()));
  } catch {
    /* never block a tool call */
  }
}

export async function runPost(): Promise<void> {
  let payload: { cwd?: string; tool_name?: string; tool_input?: Record<string, unknown> };
  try {
    payload = JSON.parse(readPayload());
  } catch {
    return;
  }
  const shape = payload.tool_name ? EDIT_TOOLS[payload.tool_name] : undefined;
  if (!shape) return;
  const args = payload.tool_input ?? {};
  const cwd = payload.cwd || process.cwd();
  const file = firstString(args, shape.pathKeys);
  if (!file) return;
  const abs = path.resolve(cwd, file);
  if (!existsSync(abs)) return;

  const snap = snapshotPath(cwd, file);
  if (!existsSync(snap)) return; // no before-image: stay quiet rather than diff against nothing
  const suffix = path.extname(abs);
  const after = `${snap}.after${suffix}`;
  try {
    copyFileSync(abs, after);
    const r = await compareFiles({ old: snap, new: after });
    // Show the real file, not the temp snapshot path.
    process.stdout.write(`${formatForTerminal(r, { label: file, maxLines: 40 })}\n`);
  } catch {
    /* a hook must never fail the tool call */
  } finally {
    discard(after);
  }
}

/** The settings.json fragment this plugin needs, with the built bin as the hook command. */
export function claudeSettings(bin: string): Record<string, unknown> {
  const pre = `${bin} hook:claude-pre`;
  const post = `${bin} hook:claude-post`;
  return {
    hooks: {
      PreToolUse: [
        {
          matcher: "Edit|MultiEdit|Write|NotebookEdit",
          hooks: [{ type: "command", command: pre }],
        },
      ],
      PostToolUse: [
        {
          matcher: "Edit|MultiEdit|Write|NotebookEdit",
          hooks: [{ type: "command", command: post }],
        },
      ],
    },
  };
}

/** The `claude mcp add` command that registers diff_compare from the CLI's MCP server. */
export function mcpAddCommand(cliBin: string): string {
  return `claude mcp add diffs --scope user -- node "${cliBin}" mcp`;
}
