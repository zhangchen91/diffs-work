/**
 * `diff_annotate` — what the DSH review panel offers, on the diffs.work side.
 *
 * The difference from `dsh-diff-approval` is only the diff window: its panel draws its own diff,
 * this one draws diffs.work's. Everything a reader does around the diff — the list of pending
 * changes, keep / revert, undo / redo, jumping to a file, opening it, importing the working tree's
 * uncommitted state — has to exist for the panel to be usable, and the only piece that provably
 * cannot be shared is the renderer.
 *
 * This module is the host half of that: one tool the agent can call, and the small persistent store
 * the panel reads. It deliberately does NOT re-implement `dsh-diff-approval`'s semantics; it records
 * the same facts in the same shape (`path`, before/after text, a decision) so the reader's habits
 * carry over, and leaves the drawing to the browser half.
 *
 * @module @diffs/dsh-plugin/annotate
 */
import { readFile, writeFile, mkdir } from "node:fs/promises";
import { existsSync } from "node:fs";
import path from "node:path";

/** The name the agent calls. Prefixed, because tool names share one flat namespace. */
export const ANNOTATE_TOOL_NAME = "diff_annotate";

/** Where pending entries live, per workspace. Mirrors `dsh-diff-approval`'s layout. */
export function pendingDir(dshHome: string): string {
  return path.join(dshHome, "diff-approval", "workspaces");
}

/** One tracked file: what it read as before the first edit, and as now. */
export interface PendingEntry {
  /** Absolute path; the entry's identity. */
  path: string;
  /** Content before the first captured change; `null` when the file did not exist. */
  before: string | null;
  /** Content after the latest captured change. */
  after: string;
  /** How many captured operations produced this entry. */
  edits: number;
  /** The first line of a note the agent left on this file, if it left one. */
  note?: string;
  /** Line range the note is about. */
  noteLines?: { start: number; end: number };
  /** The last time the entry changed, for ordering. */
  at: string;
}

/** The on-disk shape: one JSON file per workspace, exactly as the reader finds it on disk. */
export interface WorkspaceState {
  version: 1;
  entries: PendingEntry[];
}

/** Read a workspace's pending state; a missing file is an empty list, not an error. */
export async function readState(dir: string, workspaceId: string): Promise<WorkspaceState> {
  const file = path.join(dir, `${safeName(workspaceId)}.json`);
  try {
    const raw = await readFile(file, "utf8");
    const parsed = JSON.parse(raw) as WorkspaceState;
    if (parsed && Array.isArray(parsed.entries)) return { version: 1, entries: parsed.entries };
  } catch {
    // Missing or unreadable: an empty list is the honest answer, and the panel says so.
  }
  return { version: 1, entries: [] };
}

/** Write a workspace's pending state, creating the directory the first time. */
export async function writeState(dir: string, workspaceId: string, state: WorkspaceState): Promise<void> {
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, `${safeName(workspaceId)}.json`), JSON.stringify(state, null, 2), "utf8");
}

/** A workspace id is a path; a file name cannot be. */
function safeName(id: string): string {
  return id.replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 120) || "workspace";
}

/**
 * Record one captured change: the file's content now, and — on the first touch — what it read before.
 *
 * Returns the entry as stored, so the caller can report it without re-reading the list.
 */
export async function capture(
  dir: string,
  workspaceId: string,
  filePath: string,
  after: string,
  /**
   * What the file read as BEFORE the first change. `null` means the file did not exist, which is
   * how a creation is told apart from an edit — and why revert deletes in one case and restores in
   * the other. Defaulting this to `after` made a created file look unedited, so revert had nothing
   * to remove and silently kept it.
   */
  before: string | null = after,
): Promise<PendingEntry> {
  const state = await readState(dir, workspaceId);
  const existing = state.entries.find((e) => e.path === filePath);
  const at = new Date().toISOString();
  if (existing) {
    existing.after = after;
    existing.edits += 1;
    existing.at = at;
  } else {
    state.entries.unshift({ path: filePath, before, after, edits: 1, at });
  }
  await writeState(dir, workspaceId, state);
  return state.entries.find((e) => e.path === filePath)!;
}

/** Apply a decision to one entry. `keep` drops it (the change is accepted); `revert` restores. */
export async function decide(
  dir: string,
  workspaceId: string,
  filePath: string,
  action: "keep" | "revert",
): Promise<{ ok: boolean; message: string }> {
  const state = await readState(dir, workspaceId);
  const entry = state.entries.find((e) => e.path === filePath);
  if (!entry) return { ok: false, message: `没有这个待处理项：${filePath}` };
  if (action === "keep") {
    state.entries = state.entries.filter((e) => e.path !== filePath);
    await writeState(dir, workspaceId, state);
    return { ok: true, message: `已保留 ${path.basename(filePath)}` };
  }
  try {
    if (entry.before === null) {
      // The file did not exist before: reverting a creation removes it.
      const { rm } = await import("node:fs/promises");
      await rm(filePath, { force: true });
    } else {
      await writeFile(filePath, entry.before, "utf8");
    }
    state.entries = state.entries.filter((e) => e.path !== filePath);
    await writeState(dir, workspaceId, state);
    return { ok: true, message: `已还原 ${path.basename(filePath)}` };
  } catch (e) {
    return { ok: false, message: `还原失败：${e instanceof Error ? e.message : String(e)}` };
  }
}

/** The tool's argument schema, mirroring the shape a reader expects from a review tool. */
export const ANNOTATE_PARAMETERS = {
  type: "object",
  additionalProperties: false,
  required: ["path", "startLine", "note"],
  properties: {
    path: {
      type: "string",
      description: "要标注的文件：待处理列表里的路径（读过的路径也可以，会按尾部匹配）。",
    },
    startLine: { type: "integer", description: "起始行，1 起，按文件现在的样子数。" },
    endLine: { type: "integer", description: "结束行（含）。省略则只标 startLine 这一行。" },
    note: { type: "string", description: "卡片上写什么。控制在一两句话，卡片是逐行贴在代码旁边的。" },
  },
} as const;

export interface AnnotateArgs {
  path: string;
  startLine: number;
  endLine?: number;
  note: string;
}

/**
 * Build the tool definition the registry takes.
 *
 * `run` is injected so the tool has no direct dependency on the host's services: a caller that can
 * name a workspace and a file path has everything the handler needs.
 */
export function annotateToolDefinition(
  run: (args: AnnotateArgs, ctx: { workspaceId?: string; cwd?: string }) => Promise<string>,
): Record<string, unknown> {
  return {
    name: ANNOTATE_TOOL_NAME,
    description:
      "在待处理的差异卡片上逐行留一条说明，供人接着讨论。"
      + "用于解释一段调用链、指出一处可疑改动、或把一处审查发现和它的证据放在一起。"
      + "同一段行只能有一张卡片：已经被别的卡片占用的行会被拒绝，并告诉你是谁占着。",
    parameters: ANNOTATE_PARAMETERS,
    output: {
      schema: { type: "string" },
      render: (_args: unknown, value: string) => [{ type: "text", text: value }],
    },
    async execute(args: AnnotateArgs, exec: unknown): Promise<string> {
      const e = exec as { agent?: { id?: string; cwd?: string }; signal?: AbortSignal } | undefined;
      return run(args, { workspaceId: e?.agent?.id, cwd: e?.agent?.cwd });
    },
  };
}

/** Does this path name a file that exists? Used before offering a review action. */
export function fileExists(p: string): boolean {
  return existsSync(p);
}