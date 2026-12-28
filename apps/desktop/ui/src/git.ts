/**
 * The Git bridge.
 *
 * Every call goes through one Tauri command, so the front end never shells out
 * itself and the Rust side stays the only place a working tree is written to.
 */
import { invoke } from "@tauri-apps/api/core";

export interface Repo {
  path: string;
  name: string;
  branch: string;
  ahead: number;
  behind: number;
  changes: number;
}

export interface Change {
  path: string;
  status: string;
  additions: number;
  deletions: number;
  untracked: boolean;
  staged: boolean;
}

export interface FileDiff {
  path: string;
  oldText: string;
  newText: string;
  binary: boolean;
}

/** True when the page is running inside the Tauri shell rather than a plain browser. */
export const inTauri = (): boolean =>
  typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export const addRepo = (path: string) => invoke<Repo[]>("add_repo", { path });
export const removeRepo = (path: string) => invoke<Repo[]>("remove_repo", { path });
export const describeAll = () => invoke<Repo[]>("describe_all");
export const listChanges = (path: string) => invoke<Change[]>("list_changes", { path });
export const readFileDiff = (path: string, file: string) =>
  invoke<FileDiff>("read_file_diff", { path, file });
export const revertFile = (path: string, file: string, untracked: boolean) =>
  invoke<void>("revert_file", { path, file, untracked });
export const keepFile = (path: string, file: string) =>
  invoke<void>("keep_file", { path, file });

export interface StageState {
  staged: string[];
  unstaged: string[];
}

export interface CommitRow {
  sha: string;
  subject: string;
  author: string;
  date: string;
  graph: string;
}

export const getStageState = (path: string) => invoke<StageState>("stage_state", { path });
export const setStage = (path: string, file: string, staged: boolean) =>
  invoke<void>("set_stage", { path, file, staged });
export const commit = (path: string, message: string) =>
  invoke<string>("commit", { path, message });
export const getLog = (path: string, limit = 200) =>
  invoke<CommitRow[]>("log", { path, limit });
export const getBranches = (path: string) => invoke<string[]>("branches", { path });
export const checkout = (path: string, branch: string) =>
  invoke<void>("checkout", { path, branch });

export interface TerminalOutput {
  path: string;
  text: string;
  generation: number;
}

export interface CommitFile {
  path: string;
  status: string;
}

export const terminalStart = (path: string) =>
  invoke<TerminalOutput>("terminal_start", { path });
export const terminalSend = (path: string, line: string) =>
  invoke<TerminalOutput>("terminal_send", { path, line });
export const terminalRead = (path: string) =>
  invoke<TerminalOutput>("terminal_read", { path });
export const terminalClear = (path: string) => invoke<void>("terminal_clear", { path });
export const commitFiles = (path: string, sha: string) =>
  invoke<CommitFile[]>("commit_files", { path, sha });
export const commitDiff = (path: string, sha: string, file: string) =>
  invoke<string>("commit_diff", { path, sha, file });

export const launchArgs = () => invoke<string[]>("launch_args");

export interface ConflictHunk {
  ours: string;
  theirs: string;
  oursLabel: string;
  theirsLabel: string;
}

export interface Conflict {
  path: string;
  hunks: ConflictHunk[];
  text: string;
}

export const getConflicts = (path: string) => invoke<Conflict[]>("conflicts", { path });
export const resolveConflict = (path: string, file: string, choice: "ours" | "theirs" | "both") =>
  invoke<void>("resolve_conflict", { path, file, choice });
export const resolveConflictWith = (path: string, file: string, text: string) =>
  invoke<void>("resolve_conflict_with", { path, file, text });
export const isMerging = (path: string) => invoke<boolean>("is_merging", { path });

/** Stage only the named change lines (`oldLine:newLine`) of one file. */
export const stageLines = (path: string, file: string, keep: string[], excluded = false) =>
  invoke<void>("stage_lines", { path, file, keep, excluded });

export interface GraphRow {
  sha: string;
  short: string;
  subject: string;
  author: string;
  date: string;
  lanes: number[];
  lane: number;
  width: number;
  refs: string[];
  parents: string[];
}

export const getGraph = (path: string, limit = 300) =>
  invoke<GraphRow[]>("graph", { path, limit });

export interface TreeEntry {
  path: string;
  kind: string;
  ignored: boolean;
  changed: boolean;
}

export interface SearchHit {
  path: string;
  line: number;
  text: string;
}

export const getTree = (path: string) => invoke<TreeEntry[]>("tree", { path });
export const searchTree = (path: string, query: string, limit = 200) =>
  invoke<SearchHit[]>("search", { path, query, limit });

export interface BinaryDiff {
  path: string;
  oldBase64: string;
  newBase64: string;
}

export const readFileDiffBytes = (path: string, file: string) =>
  invoke<BinaryDiff>("read_file_diff_bytes", { path, file });

export interface BlameLine {
  line: number;
  sha: string;
  author: string;
  date: string;
  summary: string;
}

export const getBlame = (path: string, file: string) =>
  invoke<BlameLine[]>("blame", { path, file });

export interface GitOutcome {
  output: string;
  ok: boolean;
}

export interface StashEntry {
  reference: string;
  message: string;
}

export const gitFetch = (path: string) => invoke<GitOutcome>("git_fetch", { path });
export const gitPull = (path: string) => invoke<GitOutcome>("git_pull", { path });
export const gitPush = (path: string) => invoke<GitOutcome>("git_push", { path });
export const gitAmend = (path: string) => invoke<GitOutcome>("git_amend", { path });
export const gitStash = (path: string, message: string) =>
  invoke<GitOutcome>("git_stash", { path, message });
export const gitStashes = (path: string) => invoke<StashEntry[]>("git_stashes", { path });
export const gitStashApply = (path: string, reference: string, keep: boolean) =>
  invoke<GitOutcome>("git_stash_apply", { path, reference, keep });
export const gitStashDrop = (path: string, reference: string) =>
  invoke<GitOutcome>("git_stash_drop", { path, reference });
export const gitMergeContinue = (path: string) => invoke<GitOutcome>("git_merge_continue", { path });
export const gitMergeAbort = (path: string) => invoke<GitOutcome>("git_merge_abort", { path });

export const revealFile = (path: string, file: string) =>
  invoke<void>("reveal_file", { path, file });

export const branchDelete = (path: string, name: string, force = false) =>
  invoke<GitOutcome>("branch_delete", { path, name, force });
export const branchRename = (path: string, from: string, to: string) =>
  invoke<GitOutcome>("branch_rename", { path, from, to });
export const branchCreate = (path: string, name: string) =>
  invoke<GitOutcome>("branch_create", { path, name });
export const branchMerge = (path: string, name: string) =>
  invoke<GitOutcome>("branch_merge", { path, name });
export const gitRemotes = (path: string) => invoke<string[]>("git_remotes", { path });

export interface GroupCommitResult {
  path: string;
  commit: string;
  output: string;
  ok: boolean;
}

export const commitGroup = (paths: string[], message: string) =>
  invoke<GroupCommitResult[]>("commit_group", { paths, message });

export interface FileCommit {
  sha: string;
  short: string;
  subject: string;
  author: string;
  date: string;
}

export const fileHistory = (path: string, file: string, limit = 50) =>
  invoke<FileCommit[]>("file_history", { path, file, limit });
export const commitFileDiff = (path: string, sha: string, file: string) =>
  invoke<{ path: string; oldText: string; newText: string; binary: boolean }>("commit_file_diff", {
    path,
    sha,
    file,
  });
export const compareWith = (path: string, file: string, rev: string) =>
  invoke<{ path: string; oldText: string; newText: string; binary: boolean }>("compare_with", {
    path,
    file,
    rev,
  });

export const saveFile = (path: string, file: string, text: string) =>
  invoke<void>("save_file", { path, file, text });

/** Bytes kept before a discard, so it can be undone. */
export type FileSnapshot = Array<[string, string | null]>;

export const snapshotFiles = (path: string, files: string[]) =>
  invoke<FileSnapshot>("snapshot_files", { path, files });
export const restoreFiles = (path: string, files: FileSnapshot) =>
  invoke<void>("restore_files", { path, files });

export interface FlowState {
  main: string | null;
  develop: string | null;
  features: string[];
  releases: string[];
  hotfixes: string[];
}

export const flowState = (path: string) => invoke<FlowState>("flow_state", { path });
export const flowInit = (path: string) => invoke<GitOutcome>("flow_init", { path });
export const flowStart = (path: string, kind: string, name: string) =>
  invoke<GitOutcome>("flow_start", { path, kind, name });
export const flowFinish = (path: string, kind: string, name: string) =>
  invoke<GitOutcome>("flow_finish", { path, kind, name });

/** This process's resident memory in MB, for the status bar. */
export const memoryMb = () => invoke<number>("memory_mb");

/** The project paths the reference client already knows about. */
export const importDiffcodeProjects = () => invoke<string[]>("import_diffcode_projects");

export interface Worktree {
  path: string;
  branch: string;
  main: boolean;
}

export const gitWorktrees = (path: string) => invoke<Worktree[]>("git_worktrees", { path });

export const branchAt = (path: string, name: string, at: string) =>
  invoke<GitOutcome>("branch_at", { path, name, at });
export const tagAt = (path: string, name: string, at: string) =>
  invoke<GitOutcome>("tag_at", { path, name, at });
export const checkoutRev = (path: string, rev: string) =>
  invoke<GitOutcome>("checkout_rev", { path, rev });
export const commitPatch = (path: string, rev: string) =>
  invoke<{ path: string; oldText: string; newText: string; binary: boolean }>("commit_patch", { path, rev });
export const diffAgainst = (path: string, rev: string) =>
  invoke<{ path: string; oldText: string; newText: string; binary: boolean }>("diff_against", { path, rev });

/** Commits on this branch that the upstream does not have. */
export const unpushedCommits = (path: string) => invoke<string[]>("unpushed_commits", { path });

/** Read a file by absolute path, for a comparison outside any repository. */
export const readAny = (path: string) => invoke<string>("read_any", { path });
