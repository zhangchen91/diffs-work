/**
 * The review window: repositories on the left, their changes in the middle,
 * and the selected file's diff on the right — plus a history view and a commit
 * box, the pieces that make this a Git client rather than a diff viewer.
 *
 * The diff itself is not drawn here: `RichHunkView` from `@diffs/diff-ui` does
 * that, the same component the browser tab and the website use, so all three
 * surfaces show a change identically. This file decides what to put in it.
 */
import * as React from "react";
import { invoke } from "@tauri-apps/api/core";
import type { RichHunk } from "@diffs/diff-ui";
import { DiffView, type DiffMode } from "./DiffView";
import { diffText } from "@diffs/core-text";
import { Terminal } from "./Terminal";
import { Conflicts } from "./Conflicts";
import { GitGraph } from "./GitGraph";
import { GitActions } from "./GitActions";
import { JumpToFile, Keymap } from "./Overlays";
import { SettingsSheet } from "./SettingsSheet";
import { FileTypeIcon, FolderIcon } from "./FileIcon";
import { badgeOf, badgeTone, commitEmoji, hunksOf, mapKind, nameTone, relativeDate, repoLineTotals } from "./change-model";
import { FileTree } from "./FileTree";
import { CommandPalette, keyLabel, type Command } from "./CommandPalette";
import { DocumentDiff, isDocument, DOCUMENT_FAMILIES } from "./DocumentDiff";
import { runComparison, semToRichHunks, familyOf, alignSplitRows, lineExcluded, rowsLines, StatFigures, operationText, type OperationCounts } from "@diffs/diff-ui";
import type { FileSnapshot } from "./git";
import { loadRustEngine } from "@diffs/engine-bundle";
import {
  addRepo,
  checkout,
  commit,
  describeAll,
  getBranches,
  branchCreate,
  commitFileDiff,
  commitFiles,
  readAny,
  commitGroup,
  fileHistory,
  saveFile,
  snapshotFiles,
  restoreFiles,
  compareWith,
  branchDelete,
  branchMerge,
  branchRename,
  getBlame,
  gitRemotes,
  memoryMb,
  gitWorktrees,
  unpushedCommits,
  branchAt,
  tagAt,
  checkoutRev,
  commitPatch,
  diffAgainst,
  importDiffcodeProjects,
  flowState,
  flowInit,
  flowStart,
  flowFinish,
  gitAmend,
  gitFetch,
  gitMergeAbort,
  gitMergeContinue,
  gitPull,
  gitPush,
  gitStash,
  getGraph,
  getLog,
  getStageState,
  isMerging,
  inTauri,
  launchArgs,
  keepFile,
  listChanges,
  readFileDiff,
  readFileDiffBytes,
  revealFile,
  removeRepo,
  revertFile,
  setStage,
  stageLines,
  terminalClear,
  type Change,
  type CommitRow,
  type BlameLine,
  type GraphRow,
  type Repo,
  type StageState,
} from "./git";

/**
 * The text as far as a whitespace-insensitive comparison is concerned.
 *
 * Trailing spaces and the indentation of every line are dropped, so a
 * reformatted block does not read as a change. Line count is preserved — one
 * output line per input line — because the renderer numbers rows by position.
 */
/**
 * Turn one file's two sides into the hunks the renderer takes.
 *
 * With `ignoreWhitespace` the comparison runs over the trimmed text but the rows
 * carry the original text, so a line that only moved left still shows its real
 * indentation when it *is* a change.
 */
/** A stable colour per repository, for its tile. */
function tileColour(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 55% 45%)`;
}

/**
 * One letter for a file's kind, the reference client's own letters: `A` for a
 * file that is new to the index, `M` for a modification, `D` for a deletion,
 * `R` for a rename, `?` for a path git is not tracking yet.
 */
/** A split row as the block rule sees it: a key, a kind, two line numbers. */
function toBlockRow(r: { key: string; type: string; left?: { line: number }; right?: { line: number } }) {
  return { key: r.key, kind: r.type, oldLine: r.left?.line ?? null, line: r.right?.line ?? null };
}

/**
 * Diagnostics are written only when a `--demo-` flag asked for them.
 *
 * The arguments arrive asynchronously, so this is a flag the launch code sets
 * rather than a value read at import time.
 */
let demoLog = false;
/** True until the launch arguments say whether this is a demo run. */
let demoLogPending = true;
/** Lines logged before that answer arrived. */
const pending: string[] = [];

type Pane = "changes" | "history" | "files";

/**
 * Append a line to the app's diagnostic log.
 *
 * Module scope, not inside the component: `refresh` closes over it, and a
 * `const` declared after the callback it is used from is the classic
 * "Cannot access before initialization" the bundle fails with.
 */
function log(msg: string): void {
  // Off unless a demo asked for it — but the answer is not known until the
  // launch arguments arrive, so anything logged before then is held in memory and
  // written once they do, or dropped if they say this is a normal run.
  if (!demoLog) {
    if (!demoLogPending) return;
    pending.push(msg);
    return;
  }
  void invoke("ui_log", { line: msg }).catch(() => {
    /* not in Tauri: the log is optional */
  });
}

export function App(): React.ReactElement {
  const [repos, setRepos] = React.useState<Repo[]>([]);
  const [active, setActive] = React.useState<string | null>(null);
  /** The current selection, readable from callbacks built before it changed. */
  const activeRef = React.useRef<string | null>(null);
  activeRef.current = active;
  const [changes, setChanges] = React.useState<Change[]>([]);
  const [stage, setStageState] = React.useState<StageState>({ staged: [], unstaged: [] });
  const [selected, setSelected] = React.useState<string | null>(null);
  const [hunks, setHunks] = React.useState<RichHunk[] | null>(null);
  /** The engine's semantic result, kept so `DiffPane` can render it the way the website does. */
  const [sem, setSem] = React.useState<unknown>(null);



  /** The semantic result's own counts, shown beside the line totals. */
  const semStat = sem as {
    added?: number;
    removed?: number;
    inserts?: number;
    deletes?: number;
    updates?: number;
    moves?: number;
    hunks?: unknown[];
  } | null;
  const [binary, setBinary] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [pane, setPane] = React.useState<Pane>("changes");
  const [history, setHistory] = React.useState<CommitRow[]>([]);
  const [graphRows, setGraphRows] = React.useState<GraphRow[]>([]);
  const [branches, setBranches] = React.useState<string[]>([]);
  const [message, setMessage] = React.useState("");
  const [showTerm, setShowTerm] = React.useState(false);
  /** The terminal takes most of the window instead of its usual strip. */
  const [termBig, setTermBig] = React.useState(false);
  /** Hide the side columns and read the diff alone. */
  const [diffOnly, setDiffOnly] = React.useState(false);
  /** The open context menu for a repository row, if any. */
  /** Group key → the repositories under it, in rail order. */
  const groupedRepos = React.useMemo(() => {
    const by = new Map<string, Repo[]>();
    const singles: Array<{ group: string | null; items: Repo[] }> = [];
    for (const r of repos) {
      const parent = r.path.replace(/\/[^/]+$/, "").split("/").pop() ?? "";
      const list = by.get(parent) ?? [];
      list.push(r);
      by.set(parent, list);
    }
    for (const [group, items] of by) {
      // A group of one is just a repository: a header over a single row is noise.
      singles.push(items.length > 1 ? { group, items } : { group: null, items });
    }
    return singles;
  }, [repos]);

  /** Every repository's extra checkouts, keyed by the repository they belong to. */
  const allWorktrees = async (list: Repo[]) => {
    const out: Record<string, Array<{ path: string; branch: string }>> = {};
    await Promise.all(
      list.map(async (r) => {
        try {
          const wts = await gitWorktrees(r.path);
          const extra = wts.filter((w) => !w.main);
          if (extra.length > 0) out[r.path] = extra.map((w) => ({ path: w.path, branch: w.branch }));
        } catch {
          /* a repository we cannot read simply shows none */
        }
      }),
    );
    return out;
  };

  /** Groups that are folded in the rail. */
  const [folded, setFolded] = React.useState<Set<string>>(new Set());
  /** Filter text for the change list. */
  const [listFilter, setListFilter] = React.useState("");
  /** This repository's worktrees, so a taken branch can say who holds it. */
  /** The open menu for a commit in the history pane. */
  /** Commits the upstream does not have, for the history marker. */
  const [unpushedSet, setUnpushedSet] = React.useState<Set<string>>(new Set());
  /** The selected commit's own detail, read when it is picked. */
  const [commitInfo, setCommitInfo] = React.useState<{
    sha: string;
    subject: string;
    author: string;
    date: string;
    files: Array<{ path: string; status: string }>;
  } | null>(null);
  /** The two files of a one-off comparison, when one is open. */
  const [adHoc, setAdHoc] = React.useState<string | null>(null);
  const [commitMenu, setCommitMenu] = React.useState<{ sha: string; x: number; y: number } | null>(null);
  const [worktrees, setWorktrees] = React.useState<Array<{ path: string; branch: string; main: boolean }>>([]);
  /** repository path → the worktrees it has beyond its main checkout. */
  const [worktreesByRepo, setWorktreesByRepo] = React.useState<Record<string, Array<{ path: string; branch: string }>>>({});
  /** Hunks folded shut in the diff, by index. */
  const [foldedHunks, setFoldedHunks] = React.useState<Set<number>>(new Set());
  /** Adopt the reference client's project list on a first run. */
  const imported = React.useRef(false);
  /** A ref to the command list, so an alias can call another command. */
  const commandsRef = React.useRef<Command[] | null>(null);
  /** Resident memory, sampled for the status bar. */
  const [mem, setMem] = React.useState<number | null>(null);
  /** Hide files whose only change is a rename/reformat. */
  const [noMarker, setNoMarker] = React.useState(false);
  const [repoMenu, setRepoMenu] = React.useState<{ path: string; x: number; y: number } | null>(null);
  /** Rail and list widths, draggable within the reference client's ranges. */
  const [railW, setRailW] = React.useState(240);
  const [listW, setListW] = React.useState(300);
  /** Show the repositories column. */
  const [showSidebar, setShowSidebar] = React.useState(true);
  /** The Files tab as a flat list instead of a tree. */
  const [flatFiles, setFlatFiles] = React.useState(false);
  /** Display names that override the directory name, for "rename project". */
  const [aliases, setAliases] = React.useState<Record<string, string>>({});
  const [commitSel, setCommitSel] = React.useState<string | null>(null);
  const [demoCommand, setDemoCommand] = React.useState<string | undefined>(undefined);
  const [merging, setMerging] = React.useState(false);
  const [palette, setPalette] = React.useState(false);
  const [annotate, setAnnotate] = React.useState(false);
  const [jump, setJump] = React.useState<string | null>(null);
  /** Which list the jump overlay is showing. */
  const [jumpMode, setJumpMode] = React.useState<"all" | "recent">("all");
  const [help, setHelp] = React.useState(false);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [blame, setBlame] = React.useState<BlameLine[] | null>(null);
  const [theme, setTheme] = React.useState<"dark" | "light">("dark");
  const [mode, setMode] = React.useState<DiffMode>("split");
  /** Fold runs of unchanged lines down to `context` lines on each side. */
  /** Compare with indentation and trailing spaces dropped. */
  const [ignoreWhitespace, setIgnoreWhitespace] = React.useState(false);
  /** Hide OS droppings (`.DS_Store`, `Thumbs.db`) from the change list. */
  const [hideNoise, setHideNoise] = React.useState(false);
  /** One undone discard: what was removed, and enough to put it back. */
  /** Files opened this session, newest first, for "recent files". */
  const [recent, setRecent] = React.useState<string[]>([]);
  const [undoStack, setUndoStack] = React.useState<
    Array<{ label: string; files: FileSnapshot }>
  >([]);
  /** Use the engine's semantic pass (move/reformat detection) for code files. */
  /** The open file's own commits, when the reader asked for them. */
  /** Lines edited in place, keyed by new-side line number. */
  const [edits, setEdits] = React.useState<Map<number, string>>(new Map());
  const [commitList, setCommitList] = React.useState<
    Array<{ sha: string; short: string; subject: string; author: string; date: string }> | null
  >(null);
  /** Wrap long lines rather than scrolling sideways. */
  const [wrap, setWrap] = React.useState(false);
  /** Rows the reader *un*ticked: they stay in the working tree. Empty means the
   * whole file goes into the commit, which is how the reference client models
   * it — the boxes start ticked, and you untick what should not go in. */
  /**
   * Lines that are out of the commit, by side — the same shape the reference
   * client uses. Row keys would tie the state to one layout: the one-column and
   * two-column views key the same edit differently, so a tick made in one went
   * missing in the other.
   */
  const [excluded, setExcluded] = React.useState<{ removed: Set<number>; added: Set<number> }>({
    removed: new Set(),
    added: new Set(),
  });
  /** The two sides of the open file, kept so the diff can be re-run with more context. */
  const [sides, setSides] = React.useState<{ oldText: string; newText: string } | null>(null);
  /** The open file's line counts, from the same `diffText` the website uses. */
  const fileLines = React.useMemo(
    () => (sides ? diffText(sides.oldText, sides.newText) : { added: 0, removed: 0 }),
    [sides],
  );

  /** The raw bytes of a document pair (docx/xlsx/pptx/pdf), when the open file is one. */
  const [docPair, setDocPair] = React.useState<{ old: string; new: string } | null>(null);

  const ready = inTauri();

  /** Re-read the sidebar, the active repository's changes and its index state. */
  /** The current exclusion, readable from a timer without stale closure. */
  const excludedRef = React.useRef(excluded);
  excludedRef.current = excluded;

  /** Which refresh pass is the newest; an older one must not write. */
  const refreshTicket = React.useRef(0);

  const refresh = React.useCallback(
    async (pick: "keep" | "first" = "first") => {
      if (!ready) return;
      // Every read below is asynchronous and several refreshes can be in flight —
      // switching repository starts one while another is still running. Only the
      // newest may write: without this the older pass lands last and the panes
      // describe two different repositories at once.
      const ticket = ++refreshTicket.current;
      const stale = () => ticket !== refreshTicket.current;
      try {
        const list = await describeAll();
        if (stale()) return;
        log(`describe_all -> ${list.length} repos`);
        setRepos(list);
        // Keep the selection the reader (or a script) made; only fall back to
        // the first repository when nothing is selected at all.
        const current = activeRef.current ?? list[0]?.path ?? null;
        setActive(current);
        if (!current) return;
        const [next, state, logRows, br, g] = await Promise.all([
          listChanges(current),
          getStageState(current),
          getLog(current),
          getBranches(current),
          getGraph(current),
        ]);
        if (stale()) return;
        void allWorktrees(list).then(setWorktreesByRepo).catch(() => setWorktreesByRepo({}));
        void unpushedCommits(current).then((l) => setUnpushedSet(new Set(l))).catch(() => setUnpushedSet(new Set()));
        setChanges(next);
        setStageState(state);
        setHistory(logRows);
        setBranches(br);
        setGraphRows(g);
        log(`graph -> ${g.length} rows; changes ${next.length}`);
        // Probe later than the demo's own tab switch, so the reading is of the
        // pane the run asked for.
        window.setTimeout(() => {
          const rows = document.querySelectorAll(".graph-row").length;
          const paths = document.querySelectorAll(".graph-svg path").length;
          const dots = document.querySelectorAll(".graph-svg circle").length;
          const tabs = document.querySelectorAll(".tab").length;
          const pane = document.querySelector(".graph") ? "graph" : document.querySelector(".change-list") ? "changes" : "none";
          log(`DOM: pane=${pane} tabs=${tabs} graphRows=${rows} edges=${paths} dots=${dots}`);
        }, 6000);
        setMerging(await isMerging(current).catch(() => false));
        // Open the first changed file when nothing is picked yet, the way
        // DiffCode shows a diff as soon as a repository has changes — an empty
        // pane beside a full list is a window that looks broken.
        if (pick === "first") {
          setSelected((prev) => (prev && next.some((c) => c.path === prev) ? prev : next[0]?.path ?? null));
        }
      } catch (e) {
        log(`refresh FAILED: ${String(e)}`);
        setError(String(e));
      }
    },
    [active, ready],
  );

  React.useEffect(() => {
    void refresh();
    // `--demo` opens the terminal too, so a scripted screenshot (or a first run)
    // shows every panel at once instead of an empty half-window.
    void launchArgs()
      .then((args) => {
        demoLog = args.some((a) => a.startsWith("--demo"));
        demoLogPending = false;
        // Written in order, then the queue is emptied for good.
        for (const line of pending.splice(0)) {
          void invoke("ui_log", { line });
        }
        if (args.includes("--demo")) {
          setShowTerm(true);
          // Something real for the screenshot to show: the repository's status.
          setDemoCommand("git status --short && echo && git log --oneline -3");
          // Stage the first path and write a message, so the commit box shows
          // what it looks like when a commit is ready to go.
          window.setTimeout(() => {
            void (async () => {
              try {
                const list = await describeAll();
                const repo = list[0]?.path;
                if (!repo) return;
                const next = await listChanges(repo);
                if (next[0]) await setStage(repo, next[0].path, true);
                setStageState(await getStageState(repo));
                setMessage("demo: stage a file from the desktop client");
              } catch {
                /* the demo is cosmetic: a failure leaves the normal UI */
              }
            })();
          }, 1200);
        }
        if (args.includes("--demo-undo")) {
          window.setTimeout(() => {
            void act("revert").then(() => {
              log("undo demo: reverted");
              window.setTimeout(() => {
                void undoLast().then(() => log("undo demo: restored"));
              }, 1200);
            });
          }, 3000);
        }
        const dragArg = args.find((a) => a.startsWith("--demo-drag="));
        if (dragArg) {
          const target = Number(dragArg.split("=")[1] || "0");
          window.setTimeout(() => {
            const sp = document.querySelector(".splitter") as HTMLElement | null;
            if (!sp) return;
            const r = sp.getBoundingClientRect();
            sp.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientX: r.left + 1, clientY: r.top + 10 }));
            window.dispatchEvent(new MouseEvent("mousemove", { bubbles: true, clientX: target, clientY: r.top + 10 }));
            window.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
            window.setTimeout(() => log(`drag demo: requested ${target}, rail is ${document.querySelector(".sidebar")?.getBoundingClientRect().width}`), 300);
          }, 2500);
        }
        if (args.includes("--demo-light")) setTheme("light");
        if (args.includes("--demo-files")) {
          setPane("files");
          // Open the first two directories so a screenshot shows the nesting.
          window.setTimeout(() => {
            const rows = [...document.querySelectorAll(".ft-row")] as HTMLElement[];
            rows.filter((r) => r.textContent?.includes("apps")).slice(0, 1).forEach((r) => r.click());
            window.setTimeout(() => {
              const inner = [...document.querySelectorAll(".ft-row")] as HTMLElement[];
              inner.filter((r) => /desktop|website/.test(r.textContent ?? "")).slice(0, 1).forEach((r) => r.click());
            }, 500);
          }, 2000);
        }
        if (args.includes("--demo-settings")) window.setTimeout(() => setSettingsOpen(true), 2500);
        if (args.includes("--demo-annotate")) {
          setAnnotate(true);
        }
        const repoArg = args.find((a) => a.startsWith("--demo-repo="));
        if (repoArg) {
          const want = repoArg.split("=")[1] || "";
          const pick = (tries: number) =>
            window.setTimeout(() => {
              const rows = Array.from(document.querySelectorAll(".repo")) as HTMLElement[];
              const hit = rows.find((el) =>
                (el.getAttribute("title") ?? "").includes(want) ||
                (el.querySelector(".repo-name")?.getAttribute("title") ?? "").includes(want),
              );
              if (hit) hit.click();
              else if (tries > 0) pick(tries - 1);
            }, 500);
          pick(20);
        }
        const fileArg = args.find((a) => a.startsWith("--demo-file="));
        if (fileArg) {
          const want = fileArg.split("=")[1] || "";
          const pickFile = (tries: number) =>
            window.setTimeout(() => {
              const rows = Array.from(document.querySelectorAll(".change")) as HTMLElement[];
              const hit = rows.find((el) => (el.getAttribute("title") ?? "").includes(want));
              if (hit) {
                log(`demo-file: clicking ${hit.getAttribute("title")}`);
                hit.click();
              } else if (tries > 0) pickFile(tries - 1);
              else log(`demo-file: never found "${want}" among ${rows.length} rows`);
            }, 400);
          pickFile(60);
        }
        // `--demo-tick` unticks the third changed row, so the dimming that shows a
        // row is out of the commit can be captured rather than described.
        if (args.some((a) => a === "--demo-tick" || a.startsWith("--demo-tick="))) {
          const want = Number(args.find((a) => a.startsWith("--demo-tick="))?.split("=")[1] ?? "1");
          const tick = (tries: number) =>
            window.setTimeout(() => {
              // Inside the diff pane only, and report what was found so a
              // screenshot cannot be the only evidence.
              const pane = document.querySelector(".diff");
              const boxes = Array.from(pane?.querySelectorAll(".rd-box") ?? []) as HTMLElement[];
              log(`tick probe: pane=${!!pane} boxes=${boxes.length} want=${want}`);
              if (boxes.length > want) {
                const before = boxes[want]!.className;
                boxes[want]!.click();
                window.setTimeout(() => {
                  const after = (document.querySelectorAll(".diff .rd-box")[want] as HTMLElement | undefined)?.className;
                  log(`tick ${want}: ${before} -> ${after}`);
                }, 300);
              } else if (tries > 0) tick(tries - 1);
            }, 500);
          tick(16);
        }
        // `--demo-switch` unticks the second block, changes layout, and leaves
        // the result on screen — the only way to see whether a tick survives.
        if (args.includes("--demo-switch")) {
          const wait = (tries: number, fn: () => void) =>
            window.setTimeout(() => {
              const boxes = document.querySelectorAll(".diff .rd-box");
              if (boxes.length > 1) fn();
              else if (tries > 0) wait(tries - 1, fn);
            }, 600);
          wait(16, () => {
            const boxes = Array.from(document.querySelectorAll(".diff .rd-box")) as HTMLElement[];
            const box = boxes[1]!;
            const row = box.closest("[data-kind]") as HTMLElement | null;
            const key = row?.getAttribute("data-key") ?? "?";
            const before = box.className;
            box.click();
            window.setTimeout(() => {
              log(`switch: clicked ${key}, ${before} -> ${box.className}`);
              log(`switch: excluded removed=[${[...excludedRef.current.removed]}] added=[${[...excludedRef.current.added]}]`);
              setMode((m) => (m === "split" ? "unified" : "split"));
              window.setTimeout(() => {
                // Find the box whose row carries the same key.
                const after = Array.from(document.querySelectorAll(".diff .rd-box")) as HTMLElement[];
                const same = after.find((b) => (b.closest("[data-kind]") as HTMLElement | null)?.getAttribute("data-key") === key);
                log(`switch after: ${after.length} boxes; the ${key} row's box = ${same?.className ?? "not found"}`);
              }, 900);
            }, 400);
          });
        }
        // `--demo-stage` ticks a file in the change list and reports how long the
        // round trip took.
        if (args.includes("--demo-stage")) {
          const go = (tries: number) =>
            window.setTimeout(() => {
              const boxes = Array.from(document.querySelectorAll(".change input.tick")) as HTMLInputElement[];
              if (boxes.length > 0) {
                log(`demo-stage: ${boxes.length} rows, clicking the first`);
                boxes[0]!.click();
              } else if (tries > 0) go(tries - 1);
              else log("demo-stage: no change rows appeared");
            }, 600);
          go(60);
        }
        // `--demo-hit` asks the browser what is actually at the centre of each
        // tick box. If the answer is not the box, a real click lands elsewhere.
        if (args.includes("--demo-hit")) {
          const probe = (tries: number) =>
            window.setTimeout(() => {
              const boxes = Array.from(document.querySelectorAll(".diff .rd-box")) as HTMLElement[];
              if (boxes.length === 0 && tries > 0) return probe(tries - 1);
              for (const [i, b] of boxes.slice(0, 4).entries()) {
                const r = b.getBoundingClientRect();
                const cx = r.left + r.width / 2;
                const cy = r.top + r.height / 2;
                const at = document.elementFromPoint(cx, cy);
                log(
                  `hit ${i}: rect=${Math.round(r.width)}x${Math.round(r.height)}@${Math.round(cx)},${Math.round(cy)} ` +
                    `at=${at?.className || at?.tagName} isBox=${at === b || b.contains(at as Node)}`,
                );
              }
            }, 600);
          probe(16);
        }
        const editArg = args.find((a) => a.startsWith("--demo-edit="));
        if (editArg) {
          const target = Number(editArg.split("=")[1] || "0");
          const attempt = (tries: number) => {
            const rows = [...document.querySelectorAll(".rd-row")] as HTMLElement[];
            const code = rows[target]?.querySelector(".rd-code span");
            if (!code && tries > 0) {
              window.setTimeout(() => attempt(tries - 1), 400);
              return;
            }
            log(`edit demo: rows=${rows.length} code=${!!code}`);
            if (!code) return;
            code.dispatchEvent(new MouseEvent("dblclick", { bubbles: true }));
            window.setTimeout(() => {
              const input = document.querySelector(".rd-edit") as HTMLInputElement | null;
              log(`edit demo: input=${!!input}`);
              if (!input) return;
              const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
              setter?.call(input, `${input.value} // demo-edit`);
              input.dispatchEvent(new Event("input", { bubbles: true }));
              input.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
            }, 400);
          };
          window.setTimeout(() => attempt(25), 2500);
        }
        const caseArg = args.find((a) => a.startsWith("--demo-case="));
        if (caseArg) {
          const n = Number(caseArg.split("=")[1] || "0");
          const wait = (tries: number) => {
            window.setTimeout(() => {
              const all = [...document.querySelectorAll(".change")] as HTMLElement[];
              if (all.length > n) all[n].click();
              else if (tries > 0) wait(tries - 1);
            }, 400);
          };
          wait(10);
        }
        if (args.includes("--demo-doc")) {
          const wait = (tries: number) => {
            window.setTimeout(() => {
              const all = [...document.querySelectorAll(".change")] as HTMLElement[];
              const row =
                all.find((el) => /\.docx$/i.test(el.textContent ?? "")) ??
                all.find((el) => /\.(xlsx|pptx|pdf)$/i.test(el.textContent ?? ""));
              if (row) row.click();
              else if (tries > 0) wait(tries - 1);
            }, 500);
          };
          wait(10);
        }
        if (args.includes("--demo-palette")) window.setTimeout(() => setPalette(true), 2500);
        const flag = (name: string) => args.includes(name);
        if (flag("--demo-wrap-off")) setWrap(false);
        if (flag("--demo-unified")) setMode("unified");
        if (flag("--demo-ws")) setIgnoreWhitespace(true);
        if (args.includes("--demo-commit")) {
          const pick = (tries: number) =>
            window.setTimeout(() => {
              const row = document.querySelector(".graph-row") as HTMLElement | null;
              if (row) row.click();
              else if (tries > 0) pick(tries - 1);
            }, 500);
          pick(12);
        }
        if (args.includes("--demo-history")) {
          const wait = (tries: number) => {
            window.setTimeout(() => {
              setPane("history");
              if (tries > 0 && !document.querySelector(".graph-row")) wait(tries - 1);
            }, 500);
          };
          wait(8);
        }
      })
      .catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);

  // Blame follows the open file while annotate is on; off, nothing is read.
  React.useEffect(() => {
    if (!active || !selected || !annotate) {
      setBlame(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const rows = await getBlame(active, selected);
        if (!cancelled) {
          setBlame(rows);
          log(`blame: ${rows.length} lines for ${selected}`);
        }
      } catch (e) {
        // Silence here meant blame off and blame broken looked identical.
        if (!cancelled) {
          setBlame(null);
          log(`blame FAILED for ${selected}: ${String(e)}`);
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, selected, annotate, changes]);

  // Remember what was opened; "recent files" is the fastest way back to the
  // file you were reading two files ago.
  React.useEffect(() => {
    if (!selected) return;
    setRecent((r) => [selected, ...r.filter((x) => x !== selected)].slice(0, 30));
  }, [selected]);

  // A footprint does not need to be fresh to the second; sampling every few
  // seconds costs one short-lived process and keeps the number honest.
  React.useEffect(() => {
    const read = () => void memoryMb().then((m) => setMem(m > 0 ? m : null)).catch(() => setMem(null));
    read();
    const t = window.setInterval(read, 5000);
    return () => window.clearInterval(t);
  }, []);

  // A first run adds the repositories the other client already has, so the
  // window is not empty for someone who has been using it.
  React.useEffect(() => {
    if (!ready || imported.current || repos.length > 0) return;
    imported.current = true;
    void (async () => {
      try {
        const paths = await importDiffcodeProjects();
        for (const p of paths) await addRepo(p);
        if (paths.length > 0) {
          setNotice(`已导入 ${paths.length} 个仓库`);
          await refresh("keep");
        }
      } catch {
        /* the import is a convenience, not a requirement */
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, repos.length]);

  // Re-run the diff of the open file when a rule that shapes it changes: the
  // whitespace rule, how much context to keep, or whether to fold at all. The
  // body reads `context` and `foldUnchanged`, so they belong in the deps —
  /**
   * Show one file's two sides: run the engine when the file is code, then hand
   * the result to whichever layout is mounted.
   *
   * Both entry points go through here — the change list and a commit's file list.
   * They used to be separate, and only one of them set `sem`, which is what both
   * layouts render from, so a file opened from a commit showed nothing.
   */
  const openDiff = async (name: string, oldText: string, newText: string, binary: boolean) => {
    // Set on every open, both ways: leaving it true after a binary was the reason
    // every later text file read "二进制文件，无法按行比较".
    setBinary(binary);
    setSides({ oldText, newText });
    setSelected(name);
    if (binary) {
      setSem(null);
      setHunks([]);
      return;
    }
    const family = familyOf(name);
    // A document (docx/xlsx/pptx/pdf) has its own reader; everything else is text
    // the engine can compare, and its figures were zero because it never ran.
    if (!DOCUMENT_FAMILIES.has(family ?? "")) {
      try {
        const engine = await loadRustEngine();
        if (engine) {
          const out = await runComparison(
            { old: { name, text: oldText }, new: { name, text: newText }, family, name },
            engine,
          );
          if (out.sem) {
            const rich = semToRichHunks(out.sem);
            setSem(out.sem);
            setHunks(rich.length > 0 ? rich : hunksOf(oldText, newText, Number.MAX_SAFE_INTEGER, ignoreWhitespace));
            log(`semantic: ${out.sem.hunks.length} hunks, ${rich.length} rich`);
            return;
          }
        }
      } catch (e) {
        log(`semantic failed: ${String(e)}`);
      }
    }
    setSem(null);
    setHunks(hunksOf(oldText, newText, Number.MAX_SAFE_INTEGER, ignoreWhitespace));
  };

  // A rule that shapes the comparison changes the rows, so the file is re-read
  // through the same loader when it flips.
  React.useEffect(() => {
    if (!sides || !selected) return;
    // A binary file has no rows to reshape, and it is the only case where the
    // loader would flip a flag this effect depends on.
    if (hunks?.length === 0) return;
    void openDiff(selected, sides.oldText, sides.newText, false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ignoreWhitespace]);

  /** Load one file's two sides and hand them to the renderer. */
  React.useEffect(() => {
    if (!active || !selected) {
      setHunks(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        log(`open: ${selected} isDocument=${isDocument(selected)}`);
        if (isDocument(selected)) {
          // A document goes through the engine's own reader: bytes, not text.
          const pair = await readFileDiffBytes(active, selected);
          if (cancelled) return;
          log(`doc bytes: ${selected} old=${pair.oldBase64.length} new=${pair.newBase64.length}`);
          setDocPair({ old: pair.oldBase64, new: pair.newBase64 });
          log(`docPair set for ${selected}`);
          setBinary(false);
          setHunks([]);
          setSides(null);
          return;
        }
        setDocPair(null);
        const diff = await readFileDiff(active, selected);
        if (cancelled) return;
        // One loader for every surface, so a file opened here, from a commit's
        // list, or from file history all end up with the same state set.
        await openDiff(selected, diff.oldText, diff.newText, diff.binary);
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, selected]);


  const selectRepoRef = React.useRef<((p: string) => void) | null>(null);

  const selectRepo = async (path: string) => {
    setActive(path);
    // The rows belong to the repository that is open; this one is not open yet.
    setChanges([]);
    setSelected(null);
    // Same ticket as `refresh`: a switch and a background refresh are two passes
    // for two repositories, and the older one must not land last.
    const ticket = ++refreshTicket.current;
    try {
      const [next, state, logRows, br, g] = await Promise.all([
        listChanges(path),
        getStageState(path),
        getLog(path),
        getBranches(path),
        getGraph(path),
      ]);
      if (ticket !== refreshTicket.current) return;
      setChanges(next);
      setStageState(state);
      setHistory(logRows);
      setBranches(br);
      setGraphRows(g);
      setSelected(next[0]?.path ?? null);
    } catch (e) {
      setError(String(e));
    }
  };

  const openFolder = async () => {
    if (!ready) return;
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({ directory: true, multiple: false, title: "打开一个 Git 仓库或包含仓库的文件夹" });
    if (typeof picked !== "string") return;
    try {
      const list = await addRepo(picked);
      setRepos(list);
      const last = list[list.length - 1];
      if (last) await selectRepo(last.path);
    } catch (e) {
      setError(String(e));
    }
  };

  /**
   * Diff two files that are not in a repository — a one-off look at two drafts.
   *
   * There is no git involved, so nothing is staged or committed against it: the
   * same viewer and the same engine, with a title that says where the sides came
   * from.
   */
  const compareFiles = async () => {
    if (!ready) return;
    const { open } = await import("@tauri-apps/plugin-dialog");
    const picked = await open({ multiple: true, title: "选两个文件比较（先旧后新）" });
    const paths = Array.isArray(picked) ? picked : typeof picked === "string" ? [picked] : [];
    if (paths.length !== 2) {
      if (paths.length > 0) setError("请选两个文件。");
      return;
    }
    try {
      const [a, b] = await Promise.all(paths.map((f) => readAny(f)));
      const name = paths[1]!.split("/").pop() ?? "compare";
      await openDiff(name, a, b, false);
      setAdHoc(paths.map((f) => f.split("/").pop() ?? f).join(" → "));
    } catch (e) {
      setError(String(e));
    }
  };

  selectRepoRef.current = (p: string) => {
    void selectRepo(p);
  };

  const act = async (kind: "keep" | "revert") => {
    if (!active || !selected) return;
    const change = changes.find((c) => c.path === selected);
    if (!change) return;
    setBusy(true);
    try {
      if (kind === "keep") {
        await keepFile(active, selected);
      } else {
        // A discard has no undo of git's own, so the bytes are kept here first
        // and the toast offers them back. Twenty entries cost less than the one
        // that matters.
        const snap = await snapshotFiles(active, [selected]);
        await revertFile(active, selected, change.untracked);
        setUndoStack((st) => [{ label: `回退 ${selected.split("/").pop()}`, files: snap }, ...st].slice(0, 20));
        setNotice(`已回退 ${selected.split("/").pop()} · ⌥⌘Z 可撤销`);
      }
      await refresh("keep");
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  /** Put back whatever the last discard removed. */
  const undoLast = async () => {
    const entry = undoStack[0];
    if (!entry || !active) return;
    try {
      await restoreFiles(active, entry.files);
      setUndoStack((st) => st.slice(1));
      setNotice(`已撤销：${entry.label}`);
      await refresh("keep");
    } catch (e) {
      setError(`撤销失败：${String(e)}`);
    }
  };

  const toggleStage = async (path: string, staged: boolean) => {
    if (!active) return;
    try {
      const t0 = performance.now();
      // The reader clicked; the box moves now. The set is replaced by the real
      // one below, so a failure shows up as the tick springing back.
      setStageState((prev) => {
        const staged2 = staged
          ? prev.staged.includes(path) ? prev.staged : [...prev.staged, path]
          : prev.staged.filter((p) => p !== path);
        return { ...prev, staged: staged2 };
      });
      const t1 = performance.now();
      await setStage(active, path, staged);
      const t2 = performance.now();
      // Only what a tick can change: the change list (a fully staged file stops
      // being a change) and the staged set. The repository list, the log and the
      // graph are untouched by `git add`, and re-reading them per click is what
      // made ticking a file feel slow.
      const [next, state] = await Promise.all([listChanges(active), getStageState(active)]);
      const t3 = performance.now();
      setChanges(next);
      setStageState(state);
      log(
        `stage tick: ${(performance.now() - t0).toFixed(0)}ms for ${path} ` +
          `(setStage ${(t2 - t1).toFixed(0)}ms, reread ${(t3 - t2).toFixed(0)}ms)`,
      );
    } catch (e) {
      log(`stage tick FAILED for ${path}: ${String(e)}`);
      setError(String(e));
    }
  };

  const doCommit = async () => {
    if (!active) return;
    // Lines ticked in the view are staged now, one patch, so the commit takes
    // exactly what the reader picked — the rest stays in the working tree.
    const anyExcluded = excluded.removed.size > 0 || excluded.added.size > 0;
    if (selected && anyExcluded && changes.some((c) => c.path === selected)) {
      try {
        // Stage everything except what was unticked.
        // The stager speaks `old:new` keys; the state is line numbers, so the
        // keys are derived here, once, from the same rows the views draw.
        const keys: string[] = [];
        for (const r of allRows) if (lineExcluded(r, excluded)) keys.push(r.key);
        await stageLines(active, selected, keys, true);
        setExcluded({ removed: new Set(), added: new Set() });
        await refresh("keep");
      } catch (e) {
        setError(String(e));
        return;
      }
    }
    const stagedCount = stage.staged.length;
    if (stagedCount === 0) {
      setError("没有已暂存的改动。先点文件名前的勾选把改动放进这次提交。");
      return;
    }
    setBusy(true);
    try {
      const sha = await commit(active, message);
      setMessage("");
      await refresh("keep");
      setError(null);
      // A short confirmation, replacing the error line's slot.
      setNotice(`已提交 ${sha}`);
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  const [notice, setNotice] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 2500);
    return () => clearTimeout(t);
  }, [notice]);

  const switchBranch = async (branch: string) => {
    if (!active) return;
    const name = branch.replace(/^\*/, "").trim();
    // A branch checked out in another worktree cannot be checked out here; git
    // would refuse, so say which worktree holds it instead of failing obscurely.
    const holder = (worktreesByRepo[active] ?? []).find((w) => w.branch === name);
    if (holder) {
      setError(`分支 ${name} 已被另一个工作树占用：${holder.path}`);
      return;
    }
    try {
      await checkout(active, name);
      await refresh("keep");
    } catch (e) {
      setError(String(e));
    }
  };

  // The theme is a data attribute on <html>, so every token-driven rule flips
  // at once. Remembered across launches in localStorage.
  React.useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      localStorage.setItem("diffs-theme", theme);
    } catch {
      /* storage may be unavailable; the theme still applies for this run */
    }
  }, [theme]);
  React.useEffect(() => {
    try {
      const saved = localStorage.getItem("diffs-theme");
      if (saved === "light" || saved === "dark") setTheme(saved);
    } catch {
      /* ignore */
    }
  }, []);

  const commands = React.useMemo<Command[]>(() => {
    const list: Command[] = [
      { id: "view.changes", title: "改动列表", group: "视图", keys: "⌘1", run: () => setPane("changes") },
      { id: "view.history", title: "提交历史", group: "视图", keys: "⌘2", run: () => setPane("history") },
      { id: "view.files", title: "文件树", group: "视图", keys: "⌘3", run: () => setPane("files") },
      {
        id: "view.maximize",
        title: diffOnly ? "显示侧栏" : "只看 diff（隐藏侧栏）",
        group: "视图",
        keys: "⌘⇧M",
        run: () => setDiffOnly((v) => !v),
      },
      { id: "view.split", title: "并排视图", group: "视图", run: () => setMode("split") },
      { id: "view.unified", title: "统一视图", group: "视图", run: () => setMode("unified") },
      { id: "view.terminal", title: "打开/关闭终端", group: "视图", keys: "⌘`", run: () => setShowTerm((v) => !v), enabled: !!active },
      {
        id: "file.save",
        title: "保存当前文件",
        group: "文件",
        keys: "⌘S",
        run: () => {
          if (active && selected && sides) {
            void saveFile(active, selected, sides.newText)
              .then(() => setNotice(`已保存 ${selected.split("/").pop()}`))
              .catch((e) => setError(String(e)));
          }
        },
        enabled: !!active && !!selected && !!sides,
      },
      {
        id: "project.rename",
        title: "给仓库起个显示名…",
        group: "仓库",
        run: () => {
          if (!active) return;
          const cur = repos.find((r) => r.path === active);
          const name = window.prompt("显示名（只改这一侧的标签，不动目录名）", cur?.name ?? "");
          if (!name) return;
          setAliases((a) => ({ ...a, [active]: name }));
        },
        enabled: !!active,
      },
      { id: "term.focus", title: "聚焦终端", group: "终端", keys: "⌘⇧`", run: () => { setShowTerm(true); window.setTimeout(() => document.querySelector<HTMLInputElement>(".terminal-input")?.focus(), 120); }, enabled: !!active },
      { id: "term.maximize", title: "放大/还原终端", group: "终端", run: () => setTermBig((v) => !v), enabled: !!active },
      { id: "term.clear", title: "清空终端", group: "终端", run: () => { if (active) void terminalClear(active); }, enabled: !!active },
      { id: "term.close", title: "关闭终端", group: "终端", run: () => setShowTerm(false), enabled: !!active },
      {
        id: "view.theme",
        title: theme === "dark" ? "切换到浅色主题" : "切换到深色主题",
        group: "视图",
        keys: "⌘⇧L",
        run: () => setTheme((t) => (t === "dark" ? "light" : "dark")),
      },
      { id: "project.add", title: "添加仓库…", group: "仓库", keys: "⌘O", run: () => void openFolder(), enabled: true },
      { id: "git.refresh", title: "刷新", group: "Git", keys: "⌘R", run: () => void refresh("keep"), enabled: !!active },
      { id: "git.commit", title: "提交已暂存的改动", group: "Git", keys: "⌘↵", run: () => void doCommit(), enabled: stage.staged.length > 0 },
      { id: "nav.file", title: "跳转到文件…", group: "导航", keys: "⌘P", run: () => { setJumpMode("all"); setJump(""); }, enabled: changes.length > 0 },
      {
        id: "nav.recent",
        title: "最近的文件…",
        group: "导航",
        keys: "⌘E",
        run: () => {
          setJumpMode("recent");
          setJump("");
        },
        enabled: recent.length > 0,
      },
      {
        id: "nav.line",
        title: "跳转到行…",
        group: "导航",
        keys: "⌃G",
        run: () => {
          const n = window.prompt("跳到第几行");
          const line = Number(n);
          const el = document.querySelector<HTMLElement>(".rd-scroll");
          if (!line || !el) return;
          // Rows are a fixed 20px in the renderer; scroll so the line sits a
          // third of the way down instead of at the very top.
          el.scrollTop = Math.max(0, (line - 1) * 20 - el.clientHeight / 3);
        },
        enabled: !!selected,
      },
      { id: "nav.next", title: "下一个改动", group: "导航", keys: "⌥↓", run: () => stepFile(1), enabled: changes.length > 1 },
      { id: "nav.prev", title: "上一个改动", group: "导航", keys: "⌥↑", run: () => stepFile(-1), enabled: changes.length > 1 },
      { id: "help.keymap", title: "快捷键一览", group: "帮助", keys: "⌘/", run: () => setHelp(true) },
      { id: "app.settings", title: "设置…", group: "应用", keys: "⌘,", run: () => setSettingsOpen(true) },
      {
        id: "file.reveal",
        title: "在访达中显示",
        group: "文件",
        keys: "⌘⇧R",
        run: () => active && selected && void revealFile(active, selected).catch((e) => setError(String(e))),
        enabled: !!active && !!selected,
      },
      {
        id: "git.branch.new",
        title: "新建分支…",
        group: "Git",
        run: () => {
          const name = window.prompt("新分支名");
          if (name && active) void gitOp2(branchCreate, name);
        },
        enabled: !!active,
      },
      {
        id: "git.branch.delete",
        title: "删除分支…",
        group: "Git",
        run: () => {
          const name = window.prompt("要删除的分支名（当前分支不能删）");
          if (name && active) void gitOp2((p, n) => branchDelete(p, n), name);
        },
        enabled: !!active && branches.length > 1,
      },
      {
        id: "git.branch.rename",
        title: "重命名当前分支…",
        group: "Git",
        run: () => {
          const cur = branches.find((b) => b.startsWith("*"))?.replace(/^\*/, "").trim();
          const to = window.prompt(`把 ${cur ?? ""} 重命名为`);
          if (cur && to && active) void gitOp2((p, n) => branchRename(p, cur, n), to);
        },
        enabled: !!active,
      },
      {
        id: "git.branch.merge",
        title: "合并分支到当前…",
        group: "Git",
        run: () => {
          const name = window.prompt("要合并进来的分支名");
          if (name && active) void gitOp2(branchMerge, name);
        },
        enabled: !!active && branches.length > 1,
      },
      {
        id: "git.undo",
        title: `撤销回退${undoStack.length ? `（${undoStack[0]?.label}）` : ""}`,
        group: "Git",
        keys: "⌥⌘Z",
        run: () => void undoLast(),
        enabled: undoStack.length > 0,
      },
      { id: "git.annotate", title: "标注（blame）", group: "Git", run: () => setAnnotate((v) => !v), enabled: !!selected },
      { id: "file.compare", title: "比较两个文件…", group: "文件", keys: "⌘⇧C", run: () => void compareFiles(), enabled: ready },
      { id: "git.delete", title: "删除新增的文件…", group: "Git", run: () => void deleteNew(), enabled: !!active },
      { id: "git.graph", title: "提交图谱", group: "Git", run: () => setPane("history") },
      { id: "git.history", title: "当前文件的提交历史", group: "Git", run: () => { const m = commandsRef.current?.find((c) => c.id === "git.fileHistory"); m?.run(); }, enabled: !!selected },
      { id: "git.remotes", title: "显示远端…", group: "Git", run: () => void showRemotes(), enabled: !!active },
      { id: "git.rollback", title: "回滚（丢掉这个文件的改动）", group: "Git", run: () => void act("revert"), enabled: !!selected },
      { id: "git.stashes", title: "stash 列表", group: "Git", run: () => setNotice("见提交框上方的 stash 列表"), enabled: !!active },
      { id: "view.graph", title: "显示/隐藏提交图谱", group: "视图", run: () => setPane("history") },
      { id: "view.log", title: "提交历史", group: "视图", run: () => setPane("history") },
      { id: "view.projects", title: "仓库侧栏", group: "视图", keys: "⌘⇧S", run: () => setShowSidebar((v) => !v) },
      { id: "view.viewer", title: "diff 面板", group: "视图", run: () => setDiffOnly((v) => !v) },
      { id: "view.whitespace", title: "忽略空白差异", group: "视图", keys: "⌘⇧W", run: () => setIgnoreWhitespace((v) => !v), enabled: !!selected },
      { id: "view.wrap", title: "自动换行", group: "视图", keys: "⌥Z", run: () => setWrap((v) => !v) },
      { id: "nav.action", title: "命令面板…", group: "导航", keys: "⌘K", run: () => setPalette(true) },
      { id: "nav.everywhere", title: "随处搜索…", group: "导航", run: () => { setPane("files"); }, enabled: !!active },
      { id: "nav.locate", title: "定位当前文件", group: "导航", run: () => { if (selected) setPane("changes"); }, enabled: !!selected },
      { id: "term.new", title: "新终端", group: "终端", run: () => setShowTerm(true), enabled: !!active },
      { id: "git.fetch", title: "获取（fetch）", group: "Git", keys: "⌘⇧F", run: () => void gitOp(gitFetch), enabled: !!active },
      { id: "git.pull", title: "拉取（pull --ff-only）", group: "Git", run: () => void gitOp(gitPull), enabled: !!active },
      { id: "git.push", title: "推送（push）", group: "Git", keys: "⌘⇧P", run: () => void gitOp(gitPush), enabled: !!active },
      { id: "git.amend", title: "修订上次提交（amend）", group: "Git", run: () => void gitOp(gitAmend), enabled: !!active && stage.staged.length > 0 },
      { id: "git.stash", title: "暂存工作区（stash）", group: "Git", run: () => active && void gitStash(active, "").then((o) => { setNotice(o.output || "已暂存"); void refresh("keep"); }).catch((e) => setError(String(e))), enabled: !!active && changes.length > 0 },
      { id: "git.continue", title: "完成合并（merge --continue）", group: "Git", run: () => void gitOp(gitMergeContinue), enabled: merging },
      { id: "git.abort", title: "放弃合并（merge --abort）", group: "Git", run: () => void gitOp(gitMergeAbort), enabled: merging },
    ];
    for (const b of branches) {
      const name = b.replace(/^\*/, "").trim();
      if (!name || name === branches.find((x) => x.startsWith("*"))?.replace(/^\*/, "").trim()) continue;
      list.push({ id: `git.checkout.${name}`, title: `切换到分支 ${name}`, group: "Git", run: () => void switchBranch(name) });
    }
    return list;
  }, [theme, active, stage.staged.length, branches, sides, selected, annotate, merging, changes, aliases, repos, undoStack]);

  commandsRef.current = commands;

  // One handler for every shortcut, reading the same table the palette shows.
  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const label = keyLabel(e);
      if (!label) return;
      // ⌘K opens the palette everywhere.
      if (label === "⌘K") {
        e.preventDefault();
        setPalette((v) => !v);
        return;
      }
      if (label === "⌘P" && changes.length > 0) {
        e.preventDefault();
        setJumpMode("all");
        setJump("");
        return;
      }
      if (label === "⌥⌘Z" && undoStack.length > 0) {
        e.preventDefault();
        void undoLast();
        return;
      }
      if (label === "⌘,") {
        e.preventDefault();
        setSettingsOpen(true);
        return;
      }
      if (label === "⌘/") {
        e.preventDefault();
        setHelp(true);
        return;
      }
      if (label === "Esc") {
        if (palette) setPalette(false);
        if (jump !== null) setJump(null);
        if (help) setHelp(false);
        if (settingsOpen) setSettingsOpen(false);
        return;
      }
      const hit = commands.find((c) => c.keys === label && c.enabled !== false);
      if (hit) {
        e.preventDefault();
        hit.run();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [commands, palette, jump, help, settingsOpen, changes.length, selected, undoStack]);

  /**
   * What the view should draw as ticked: every changed row of the open file,
   * minus the ones the reader unticked. Deriving it (rather than storing ticks
   * per file) means a reload cannot leave a stale tick behind.
   */
  /**
   * Bumped whenever the change list differs from the last one, so the file tree
   * re-reads. A count would miss "one file deleted, another created".
   */
  const [treeRevision, setTreeRevision] = React.useState(0);
  const treeKey = React.useMemo(
    () => changes.map((c) => `${c.path}:${c.status}`).sort().join("|"),
    [changes],
  );
  const treeKeyRef = React.useRef(treeKey);
  React.useEffect(() => {
    if (treeKeyRef.current === treeKey) return;
    treeKeyRef.current = treeKey;
    setTreeRevision((n) => n + 1);
  }, [treeKey]);

  /** Every changed row, from the model both layouts draw. */
  const allRows = React.useMemo(() => {
    if (!sem) return [];
    return alignSplitRows((sem as { hunks: never[] }).hunks)
      .rows.filter((r) => r.type !== "context")
      .map(toBlockRow);
  }, [sem]);

  // Only the exclusion changes on a click, so this walks `allRows` — already
  // aligned once — instead of re-aligning the model to throw the result away.
  const includedRows = React.useMemo<Set<string>>(() => {
    if (sem) return new Set(allRows.filter((r) => !lineExcluded(r, excluded)).map((r) => r.key));
    const all = new Set<string>();
    for (const h of hunks ?? []) {
      for (const l of h.lines) if (l.kind !== "equal") all.add(`${l.oldLine ?? ""}:${l.newLine ?? ""}`);
    }
    for (const n of excluded.removed) all.delete(`${n}:`);
    for (const n of excluded.added) all.delete(`:${n}`);
    return all;
  }, [sem, allRows, hunks, excluded]);

  /**
   * Change one line of the open file and write it back.
   *
   * The edit goes into the new side of the working text and is saved straight
   * away, so what the diff shows after the refresh is what is on disk — an edit
   * that only lived in the view would disagree with the next `git status`.
   */
  const applyEdit = async (line: number, text: string) => {
    if (!active || !selected || !sides) return;
    const lines = sides.newText.split("\n");
    if (line < 1 || line > lines.length) return;
    // Seeding the editor: remember the pending value and stop.
    if (lines[line - 1] === text) {
      log(`edit seed line=${line}`);
      setEdits((m) => new Map(m).set(line, text));
      return;
    }
    log(`edit commit line=${line} text=${text.slice(0, 40)}`);
    lines[line - 1] = text;
    const next = lines.join("\n");
    try {
      await saveFile(active, selected, next);
      // Through the same loader the first open uses, so `sem` is rebuilt too —
      // painting only `hunks` left the pane showing the pre-edit diff.
      await openDiff(selected, sides.oldText, next, false);
      setEdits((m) => {
        const n = new Map(m);
        n.delete(line);
        return n;
      });
      await refresh("keep");
    } catch (e) {
      setError(`保存失败：${String(e)}`);
    }
  };

  /**
   * Drag a column edge. Rail 200–480 is the reference client's range; the list
   * keeps a floor so a file name is still readable and a ceiling so the diff
   * never disappears.
   */
  const startDrag = (which: "rail" | "list") => (e: React.MouseEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = which === "rail" ? railW : listW;
    const move = (ev: MouseEvent) => {
      const d = ev.clientX - startX;
      if (which === "rail") setRailW(Math.min(480, Math.max(200, startW + d)));
      else setListW(Math.min(560, Math.max(220, startW + d)));
    };
    const up = () => {
      window.removeEventListener("mousemove", move);
      window.removeEventListener("mouseup", up);
    };
    window.addEventListener("mousemove", move);
    window.addEventListener("mouseup", up);
  };

  /** Delete the files that are new (not in HEAD), after keeping a snapshot. */
  const deleteNew = async () => {
    if (!active) return;
    const untracked = changes.filter((c) => c.untracked).map((c) => c.path);
    if (untracked.length === 0) {
      setNotice("没有新增的文件。");
      return;
    }
    try {
      const snap = await snapshotFiles(active, untracked);
      for (const f of untracked) await revertFile(active, f, true);
      setUndoStack((st) => [{ label: `删除 ${untracked.length} 个新增文件`, files: snap }, ...st].slice(0, 20));
      setNotice(`已删除 ${untracked.length} 个新增文件 · ⌥⌘Z 可撤销`);
      await refresh("keep");
    } catch (e) {
      setError(String(e));
    }
  };

  /** List the configured remotes. */
  const showRemotes = async () => {
    if (!active) return;
    try {
      const list = await gitRemotes(active);
      setNotice(list.length ? `远端：${list.join("、")}` : "没有配置远端。");
    } catch (e) {
      setError(String(e));
    }
  };

  // Picking a commit reads its files; the graph keeps the row highlighted.
  React.useEffect(() => {
    if (!active || !commitSel) {
      setCommitInfo(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const row = graphRows.find((r) => r.sha === commitSel);
        const files = await commitFiles(active, commitSel);
        if (cancelled) return;
        setCommitInfo({
          sha: commitSel,
          subject: row?.subject ?? "",
          author: row?.author ?? "",
          date: row?.date ?? "",
          files: files.map((f) => ({ path: f.path, status: f.status })),
        });
      } catch {
        if (!cancelled) setCommitInfo(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, commitSel, graphRows]);

  /** Show a commit's own diff, or the working tree against it. */
  const showCommitDiff = async (sha: string, againstWorktree: boolean) => {
    if (!active) return;
    try {
      const d = againstWorktree ? await diffAgainst(active, sha) : await commitPatch(active, sha);
      setSides({ oldText: d.oldText, newText: d.newText });
      setHunks(d.binary ? [] : hunksOf(d.oldText, d.newText, Number.MAX_SAFE_INTEGER, false));
      setSelected(sha);
      setNotice(againstWorktree ? `工作区 与 ${sha.slice(0, 7)} 的差异` : `提交 ${sha.slice(0, 7)} 的改动`);
    } catch (e) {
      setError(String(e));
    }
  };

  /** Branch or tag a commit. */
  const gitOpAt = async (
    op: (p: string, name: string, at: string) => Promise<{ output: string; ok: boolean }>,
    name: string,
    at: string,
  ) => {
    if (!active) return;
    try {
      const out = await op(active, name, at);
      if (out.ok) setNotice(out.output || "完成");
      else setError(out.output || "git 拒绝了这次操作");
      await refresh("keep");
    } catch (e) {
      setError(String(e));
    }
  };

  /** Check out one revision. */
  const gitOpRev = async (rev: string) => {
    if (!active) return;
    try {
      const out = await checkoutRev(active, rev);
      if (out.ok) setNotice(out.output || "已切换");
      else setError(out.output || "git 拒绝了这次操作");
      await refresh("keep");
    } catch (e) {
      setError(String(e));
    }
  };

  /** Run one git operation against a named repository, not the open one. */
  const gitOp2Op = async (repo: string, op: (p: string) => Promise<{ output: string; ok: boolean }>) => {
    try {
      const out = await op(repo);
      if (out.ok) setNotice(out.output.split("\n")[0] || "完成");
      else setError(out.output || "git 拒绝了这次操作");
      await refresh("keep");
    } catch (e) {
      setError(String(e));
    }
  };

  /** Move the selection through the change list. */
  const stepFile = (delta: number) => {
    if (changes.length === 0) return;
    const at = changes.findIndex((c) => c.path === selected);
    const next = (at < 0 ? 0 : at + delta + changes.length) % changes.length;
    setSelected(changes[next]!.path);
  };

  /** The same, for an operation that also takes an argument. */
  const gitOp2 = async (
    op: (p: string, arg: string) => Promise<{ output: string; ok: boolean }>,
    arg: string,
  ) => {
    if (!active) return;
    try {
      const out = await op(active, arg);
      if (out.ok) setNotice(out.output.split("\n")[0] || "完成");
      else setError(out.output || "git 拒绝了这次操作");
      await refresh("keep");
    } catch (e) {
      setError(String(e));
    }
  };

  /** Run one git operation, report what it said, and refresh the panes. */
  const gitOp = async (op: (p: string) => Promise<{ output: string; ok: boolean }>) => {
    if (!active) return;
    try {
      const out = await op(active);
      if (out.ok) setNotice(out.output.split("\n")[0] || "完成");
      else setError(out.output || "git 拒绝了这次操作");
      await refresh("keep");
    } catch (e) {
      setError(String(e));
    }
  };

  // `.DS_Store` gets created by Finder simply for opening a folder, so a review
  // list full of them is noise the reader did not ask for.
  const listed = React.useMemo(
    () =>
      changes
        .filter((c) => !hideNoise || !/(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(c.path))
        .filter((c) => !listFilter.trim() || c.path.toLowerCase().includes(listFilter.trim().toLowerCase()))
        // numstat comes from `diff HEAD`, which does not list an untracked file —
        // so its counts are both zero and the filter would hide every new file
        // along with the pure renames it is meant to hide.
        .filter((c) => !noMarker || c.additions > 0 || c.deletions > 0),
    [changes, hideNoise, listFilter, noMarker],
  );

  // One rule for every total on screen; `repoLineTotals` is where it lives.
  const total = repoLineTotals(listed);

  // The repository's four operations, one engine pass per changed file, in the
  // background. The header shows the line counts at once and fills this in when it
  // arrives: waiting for 43 engine calls before the first paint is the trade this
  // avoids.
  React.useEffect(() => {
    if (!active || listed.length === 0) {
      setRepoOps(null);
      return;
    }
    let cancelled = false;
    const run = async () => {
      const engine = await loadRustEngine().catch(() => null);
      if (!engine) return;
      const sum = { inserts: 0, deletes: 0, updates: 0, moves: 0 };
      const per: Record<string, OperationCounts> = {};
      for (const c of listed) {
        if (cancelled) return;
        try {
          const d = await readFileDiff(active, c.path);
          if (d.binary) continue;
          const out = await runComparison(
            { old: { name: c.path, text: d.oldText }, new: { name: c.path, text: d.newText }, family: familyOf(c.path), name: c.path },
            engine,
          );
          if (!out.sem) continue;
          const one = {
            inserts: out.sem.inserts ?? 0,
            deletes: out.sem.deletes ?? 0,
            updates: out.sem.updates ?? 0,
            moves: out.sem.moves ?? 0,
          };
          per[c.path] = one;
          sum.inserts += one.inserts;
          sum.deletes += one.deletes;
          sum.updates += one.updates;
          sum.moves += one.moves;
        } catch {
          /* a file the engine cannot read simply does not contribute */
        }
      }
      if (!cancelled) {
        setRepoOps(sum);
        setFileOps(per);

      }
    };
    void run();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, listed.map((c) => c.path).join("|")]);
  /** The repository's four operations, summed in the background. */
  const [repoOps, setRepoOps] = React.useState<OperationCounts | null>(null);
  /** Each file's own operations, as the background pass computes them. */
  const [fileOps, setFileOps] = React.useState<Record<string, OperationCounts>>({});
  React.useEffect(() => {
    log(`totals: +${total.add}-${total.del} files=${listed.length}`);
  }, [total.add, total.del, listed.length]);
  const isStaged = (p: string) => stage.staged.includes(p);

  /** One repository row in the rail. */
  const renderRepo = (r: Repo) => (
            <div
        key={r.path}
        className={"repo" + (r.path === active ? " active" : "")}
        onClick={() => void selectRepo(r.path)}
        onContextMenu={(e) => {
          e.preventDefault();
          setRepoMenu({ path: r.path, x: e.clientX, y: e.clientY });
        }}
      >
        {/* One row, the way the reference client lays a project out: a
            coloured tile, the name, then the state at the right edge —
            branch, ahead/behind and the change count. */}
        <div className="repo-line">
          <span className="repo-tile" style={{ background: tileColour(r.path) }}>
            {(aliases[r.path] ?? r.name).slice(0, 1).toUpperCase()}
          </span>
          <span className="repo-name" title={r.path}>
            {aliases[r.path] ?? r.name}
          </span>
          <span className="spacer" />
          <span className="repo-branch">{r.branch}</span>
          {r.ahead > 0 ? <span className="repo-ahead">↑{r.ahead}</span> : null}
          {r.behind > 0 ? <span className="repo-behind">↓{r.behind}</span> : null}
          <span className="repo-count">{r.changes}</span>
        </div>
        {/* A worktree is another checkout of the same repository; it belongs in
            the rail under the project it came from, not hidden behind a menu. */}
        {(worktreesByRepo[r.path] ?? []).map((w) => (
          <button
            key={w.path}
            className={"wt-row" + (w.path === active ? " active" : "")}
            onClick={(e) => {
              e.stopPropagation();
                void addRepo(w.path)
                  .then(() => selectRepoRef.current?.(w.path))
                  .catch((e) => setError(String(e)));
            }}
            title={w.path}
          >
            <span className="wt-glyph">⎇</span>
            <span className="wt-branch">{w.branch}</span>
            <span className="wt-path">{w.path.split("/").pop()}</span>
          </button>
        ))}
      </div>

  );

  /** One row of the change list. `dir` is the group it sits under, if any. */
  const renderChange = (c: Change, dir = "") => {
    // Under a directory head the tail is what is left to show.
    const leaf = dir && c.path.startsWith(dir + "/") ? c.path.slice(dir.length + 1) : c.path;
    return (
      <div
        key={c.path}
        className={"change" + (c.path === selected ? " active" : "")}
        onClick={() => setSelected(c.path)}
        title={c.path}
      >
        <input
          type="checkbox"
          className="tick"
          checked={isStaged(c.path)}
          onChange={(e) => {
            e.stopPropagation();
            void toggleStage(c.path, e.target.checked);
          }}
          onClick={(e) => e.stopPropagation()}
        />
        <FileTypeIcon name={leaf} size={13} />
        <span className={"path " + nameTone(c)}>
          <span className="path-name">{leaf}</span>
        </span>
        <span className="stat">
          {fileOps[c.path] ? (
            <span className="stat-ops">{operationText(fileOps[c.path])}</span>
          ) : (
            <>
              {c.additions > 0 ? <span className="add">+{c.additions}</span> : null}
              {c.deletions > 0 ? <span className="del">−{c.deletions}</span> : null}
            </>
          )}
        </span>
        <span className={"kind " + badgeTone(badgeOf(c))}>{badgeOf(c)}</span>
      </div>
    );
  };

  return (
    <div className="app">
      <header className="titlebar" data-tauri-drag-region>
        <span className="brand">diffs.work</span>
        <button className="ghost" onClick={openFolder} disabled={!ready}>
          + 添加仓库
        </button>
        <button className="ghost" onClick={() => void refresh("keep")} disabled={!ready}>
          刷新
        </button>
        <button className="ghost" onClick={() => setPalette(true)} title="命令面板（⌘K）">
          命令
        </button>
        {active && branches.length > 0 ? (
          <select
            className="branch-select"
            value={branches.find((b) => b.startsWith("*"))?.slice(1).trim() ?? ""}
            onChange={(e) => void switchBranch(e.target.value)}
          >
            {branches.map((b) => {
              const current = b.startsWith("*");
              const name = b.replace(/^\*/, "").trim();
              return (
                <option key={name} value={name}>
                  {current ? `● ${name}` : name}
                </option>
              );
            })}
          </select>
        ) : null}
        <button
          className={"ghost" + (showTerm ? " on" : "")}
          onClick={() => setShowTerm((v) => !v)}
          disabled={!active}
          title="在此仓库里打开一个 shell"
        >
          终端
        </button>
        <span className="spacer" />
        <StatFigures
          className="totals"
          added={total.add}
          removed={total.del}
          operations={repoOps}
        />
      </header>

      {!ready ? (
        <div className="notice">这个窗口需要在 diffs.work 桌面应用中打开（Tauri 外壳未检测到）。</div>
      ) : null}
      {error ? (
        <div className="notice error" onClick={() => setError(null)}>
          {error}
        </div>
      ) : null}
      {notice ? <div className="notice ok">{notice}</div> : null}

      {commitMenu ? (
        <>
          <div className="menu-scrim" onClick={() => setCommitMenu(null)} />
          <div className="ctx-menu" style={{ left: commitMenu.x, top: commitMenu.y }}>
            {[
              { label: "与工作区对比", run: () => void showCommitDiff(commitMenu.sha, true) },
              { label: "查看这次提交的改动", run: () => void showCommitDiff(commitMenu.sha, false) },
              { label: "—", run: () => {} },
              {
                label: "从这里新建分支…",
                run: () => {
                  const n = window.prompt("分支名");
                  if (n && active) void gitOpAt(branchAt, n, commitMenu.sha);
                },
              },
              {
                label: "在这里打标签…",
                run: () => {
                  const n = window.prompt("标签名");
                  if (n && active) void gitOpAt(tagAt, n, commitMenu.sha);
                },
              },
              { label: "切换到这次提交", run: () => void gitOpRev(commitMenu.sha) },
            ].map((item, i) =>
              item.label === "—" ? (
                <div key={i} className="ctx-sep" />
              ) : (
                <button
                  key={i}
                  className="ctx-item"
                  onClick={() => {
                    setCommitMenu(null);
                    item.run();
                  }}
                >
                  {item.label}
                </button>
              ),
            )}
          </div>
        </>
      ) : null}
      {repoMenu ? (
        <>
          {/* A click anywhere closes it, including on the row that opened it. */}
          <div className="menu-scrim" onClick={() => setRepoMenu(null)} onContextMenu={(e) => { e.preventDefault(); setRepoMenu(null); }} />
          <div className="ctx-menu" style={{ left: repoMenu.x, top: repoMenu.y }}>
            {[
              { label: "获取（fetch）", run: () => void gitOp2Op(repoMenu.path, gitFetch) },
              { label: "拉取（pull）", run: () => void gitOp2Op(repoMenu.path, gitPull) },
              { label: "推送（push）", run: () => void gitOp2Op(repoMenu.path, gitPush) },
              { label: "—", run: () => {} },
              { label: "一次提交全部仓库…", run: () => setRepoMenu(null) },
              {
                label: "移除这个仓库",
                run: () =>
                  void removeRepo(repoMenu.path)
                    .then(() => refresh("keep"))
                    .catch((e) => setError(String(e))),
              },
            ].map((item, i) =>
              item.label === "—" ? (
                <div key={i} className="ctx-sep" />
              ) : (
                <button
                  key={i}
                  className="ctx-item"
                  onClick={() => {
                    setRepoMenu(null);
                    item.run();
                  }}
                >
                  {item.label}
                </button>
              ),
            )}
          </div>
        </>
      ) : null}
      {palette ? <CommandPalette commands={commands} onClose={() => setPalette(false)} /> : null}
      {jump !== null ? (
        <JumpToFile
          files={jumpMode === "recent" ? recent : changes.map((c) => c.path)}
          onPick={(f) => setSelected(f)}
          onClose={() => setJump(null)}
        />
      ) : null}
      {help ? <Keymap commands={commands} onClose={() => setHelp(false)} /> : null}
      {settingsOpen ? (
        <SettingsSheet
          settings={{ theme, ignoreWhitespace, wrap, hideNoise, annotate }}
          onChange={(patch) => {
            if (patch.theme) setTheme(patch.theme);
            if (patch.ignoreWhitespace !== undefined) setIgnoreWhitespace(patch.ignoreWhitespace);
            if (patch.wrap !== undefined) setWrap(patch.wrap);
            if (patch.hideNoise !== undefined) setHideNoise(patch.hideNoise);
            if (patch.annotate !== undefined) setAnnotate(patch.annotate);
          }}
          commands={commands}
          onClose={() => setSettingsOpen(false)}
        />
      ) : null}

      <div
        className={"body" + (diffOnly ? " diff-only" : "") + (showSidebar ? "" : " no-side")}
        style={{ "--rail": `${railW}px`, "--list": `${listW}px` } as React.CSSProperties}
      >
        <aside className="sidebar">
          <div className="section-title">仓库</div>
          {repos.length > 1 ? (
            <div className="repo-tabs">
              {repos.slice(0, 8).map((r) => (
                <button
                  key={r.path}
                  className={"repo-tab" + (r.path === active ? " on" : "")}
                  onClick={() => void selectRepo(r.path)}
                  title={r.path}
                >
                  {aliases[r.path] ?? r.name}
                </button>
              ))}
            </div>
          ) : null}
          <div className="rail-projects">
          {repos.length === 0 ? <p className="empty">还没有仓库。点「+ 添加仓库」选一个。</p> : null}
          {groupedRepos.map(({ group, items }) =>
            group ? (
              <div key={group} className="repo-group">
                <button
                  className="group-head"
                  onClick={() =>
                    setFolded((f) => {
                      const n = new Set(f);
                      if (n.has(group)) n.delete(group);
                      else n.add(group);
                      return n;
                    })
                  }
                >
                  <span className="group-chevron">{folded.has(group) ? "▸" : "▾"}</span>
                  <span className="group-name">{group}</span>
                  <span className="group-count">{items.length}</span>
                </button>
                {folded.has(group) ? null : <div className="group-items">{items.map(renderRepo)}</div>}
              </div>
            ) : (
              <React.Fragment key={items[0]!.path}>{items.map(renderRepo)}</React.Fragment>
            ),
          )}
          </div>
          {/* Below the projects, inside the rail: the reference client puts the
              file tree here rather than in a tab of its own, so the repository
              and its files are one column you read top to bottom. */}
          {active ? (
            <>
              <div className="rail-divider" />
              <div className="rail-tree">
                <FileTree
                  path={active}
                  revision={treeRevision}
                  flat={flatFiles}
                  onToggleFlat={() => setFlatFiles((v) => !v)}
                  onOpen={(f) => setSelected(f)}
                />
              </div>
            </>
          ) : null}
        </aside>
        <div className="splitter" onMouseDown={startDrag("rail")} title="拖动调整仓库列宽" />

        <section className="middle">
          <div className="tabs">
            <button
              className={"tab" + (pane === "changes" ? " on" : "")}
              onClick={() => setPane("changes")}
            >
              改动 {listed.length}
            </button>
            <button
              className={"tab" + (pane === "history" ? " on" : "")}
              onClick={() => setPane("history")}
            >
              历史
            </button>
            <span className="spacer" />
            {active ? (
              <button
                className="link"
                onClick={() => {
                  void removeRepo(active)
                    .then(setRepos)
                    .catch((e) => setError(String(e)));
                  setActive(null);
                  setChanges([]);
                  setSelected(null);
                }}
              >
                移除
              </button>
            ) : null}
          </div>

          <div className="list-tools">
            <input
              className="list-filter"
              value={listFilter}
              placeholder="筛选文件"
              onChange={(e) => setListFilter(e.target.value)}
              title="按路径筛选改动"
            />
            <button
              className={"icon-btn" + (hideNoise ? "" : " on")}
              onClick={() => setHideNoise((v) => !v)}
              title={hideNoise ? "显示 .DS_Store 等系统文件" : "隐藏 .DS_Store 等系统文件"}
            >
              {hideNoise ? "◉" : "◎"}
            </button>
            <button
              className={"icon-btn" + (noMarker ? " on" : "")}
              onClick={() => setNoMarker((v) => !v)}
              title="隐藏没有增删的文件（纯重命名）"
            >
              ⊞
            </button>
          </div>
          {pane === "history" ? (
            graphRows.length > 0 ? (
              <GitGraph
                rows={graphRows}
                selected={commitSel}
                onSelect={setCommitSel}
                onMenu={(sha, x, y) => setCommitMenu({ sha, x, y })}
                unpushed={unpushedSet}
              />
            ) : (
              <p className="empty center">{active ? "没有可显示的提交。" : "先添加一个仓库。"}</p>
            )
          ) : null}
          {/* The commit picked in the graph, below it — the reference client
              fills this space rather than leaving it empty. */}
          {pane === "history" && commitInfo ? (
              <div className="commit-detail">
                <div className="cd-subject">{commitEmoji(commitInfo.subject)}</div>
                <div className="cd-meta">
                  <span>{commitInfo.author}</span>
                  <span className="cd-dot">·</span>
                  <span>{commitInfo.date}</span>
                  <span className="cd-dot">·</span>
                  <span className="cd-sha" title="点击复制">{commitInfo.sha.slice(0, 7)}</span>
                </div>
                <div className="cd-files">
                  {commitInfo.files.map((f) => (
                    <button
                      key={f.path}
                      className="cd-file"
                      title={f.path}
                      onClick={() => {
                        if (!active) return;
                        void commitFileDiff(active, commitInfo.sha, f.path)
                          .then((d) => openDiff(f.path, d.oldText, d.newText, d.binary))
                          .catch((e) => setError(String(e)));
                      }}
                    >
                      <FileTypeIcon name={f.path.split("/").pop() ?? f.path} size={12} />
                      <span className="cd-file-name">{f.path.split("/").pop()}</span>
                      <span className={"kind " + badgeTone(f.status.trim()[0] ?? "M")}>{f.status.trim()[0]}</span>
                    </button>
                  ))}
                </div>
              </div>
          ) : pane === "files" ? (
            <FileTree
              path={active ?? ""}
              revision={treeRevision}
              flat={flatFiles}
              onOpen={(file) => {
                // Opening a file that is not in the change list shows its
                // working-tree content against HEAD through the same viewer.
                setSelected(file);
                setPane("changes");
              }}
            />
          ) : pane === "changes" ? (
            <>
              <div className="change-list">
                {(() => {
                  // Group by directory the way the reference client does: a change
                  // list that spells every full path is a list you scan rather
                  // than read. Each directory carries its own +/− totals.
                  const groups = new Map<string, typeof listed>();
                  for (const c of listed) {
                    const dir = c.path.includes("/") ? c.path.slice(0, c.path.lastIndexOf("/")) : "";
                    const list = groups.get(dir) ?? [];
                    list.push(c);
                    groups.set(dir, list);
                  }
                  return [...groups.entries()].map(([dir, items]) => (
                    <div key={dir || "."} className="cg">
                      {dir ? (
                        <div className="cg-head" title={dir}>
                          <FolderIcon size={13} />
                          <span className="cg-name">{dir.split("/").pop()}</span>
                          <span className="cg-count">{items.length} 个文件</span>
                          <span className="cg-path">{dir}</span>
                          <span className="cg-stat">
                            <span className="cgs-add">+{repoLineTotals(items).add}</span>
                            <span className="cgs-del">−{repoLineTotals(items).del}</span>
                          </span>
                        </div>
                      ) : null}
                      <div className={dir ? "cg-items" : ""}>
                        {items.map((c) => renderChange(c, dir))}
                      </div>
                    </div>
                  ));
                })()}
              </div>

              {active ? (
                <GitActions
                  path={active}
                  merging={merging}
                  onChanged={() => void refresh("keep")}
                  onReport={(text, ok) => (ok ? setNotice(text.split("\n")[0] ?? "") : setError(text))}
                />
              ) : null}
              <div className="commit-box">
                <textarea
                  className="commit-input"
                  placeholder="提交说明…"
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  rows={3}
                />
                <div className="commit-row">
                  <span className="staged-count">{stage.staged.length} 个已暂存</span>
                  <button
                    className="primary"
                    onClick={() => void doCommit()}
                    disabled={busy || stage.staged.length === 0}
                  >
                    提交
                  </button>
                </div>
              </div>
            </>
          ) : null}
        </section>
        <div className="splitter" onMouseDown={startDrag("list")} title="拖动调整列表宽度" />

        <main className="diff">
          {selected ? (
            <div className="diff-bar">
              <span className="diff-path">{adHoc ? `比较：${adHoc}` : selected}</span>
              {adHoc ? (
                <button className="link" onClick={() => setAdHoc(null)} title="结束这次比较">
                  结束比较
                </button>
              ) : null}
              <span className="spacer" />
              <div className="seg">
                <button className={mode === "split" ? "on" : ""} onClick={() => setMode("split")} title="并排视图">▥</button>
                <button className={mode === "unified" ? "on" : ""} onClick={() => setMode("unified")} title="统一视图（单栏）">▤</button>
              </div>
              <button
                className={"ghost" + (wrap ? " on" : "")}
                onClick={() => setWrap((v) => !v)}
                title="长行自动换行，而不是横向滚动"
              >
                <span className="icon">↵</span>
              </button>
              <button
                className={"ghost" + (ignoreWhitespace ? " on" : "")}
                onClick={() => setIgnoreWhitespace((v) => !v)}
                title="比较时忽略缩进和行尾空格"
              >
                <span className="icon">⇥</span>
              </button>
              <button
                className={"ghost" + (annotate ? " on" : "")}
                onClick={() => setAnnotate((v) => !v)}
                title="标注每一行最后是谁改的（git blame）"
              >
                <span className="icon">♟</span>
              </button>
              <button className="primary" onClick={() => void act("keep")} disabled={busy}>
                <span className="icon">✓</span>
              </button>
              <button className="ghost" onClick={() => void act("revert")} disabled={busy}>
                <span className="icon">↺</span>
              </button>
            </div>
          ) : null}
          {merging && active ? (
            <Conflicts path={active} onResolved={() => void refresh("keep")} />
          ) : null}
          <div className="diff-scroll" style={showTerm ? { flex: "1 1 55%" } : undefined}>
            {commitList ? (
              <div className="file-hist">
                <div className="fh-head">
                  <span>{selected} 的历史（{commitList.length}）</span>
                  <button className="link" onClick={() => setCommitList(null)}>
                    关闭
                  </button>
                </div>
                {commitList.map((c) => (
                  <button
                    key={c.sha}
                    className="fh-row"
                    onClick={() => {
                      if (!active || !selected) return;
                      void commitFileDiff(active, c.sha, selected)
                        .then((d) => {
                          void openDiff(selected, d.oldText, d.newText, d.binary);
                          setNotice(`${c.short} ${c.subject}`);
                        })
                        .catch((e) => setError(String(e)));
                    }}
                  >
                    <span className="fh-sha">{c.short}</span>
                    <span className="fh-subject">{c.subject}</span>
                    <span className="fh-meta">{c.author} · {c.date}</span>
                  </button>
                ))}
              </div>
            ) : null}
            {!selected && pane === "history" ? (
              <p className="empty center">右键一次提交，查看它的改动或从这里建分支。</p>
            ) : !selected ? (
              <p className="empty center">从左边选一个文件查看改动。</p>
            ) : docPair ? (
              <DocumentDiff path={selected} oldBase64={docPair.old} newBase64={docPair.new} />
            ) : binary ? (
              <p className="empty center">二进制文件，无法按行比较。</p>
            ) : hunks && hunks.length === 0 ? (
              <p className="empty center">这个文件没有文本差异。</p>
            ) : hunks ? (
              <DiffView
                hunks={hunks}
                file={selected}
                mode={mode}
                sem={sem}
                beforeText={sides?.oldText}
                afterText={sides?.newText}
                annotate={annotate}
                wrap={wrap}
                folded={foldedHunks}
                onToggleFold={(i) =>
                  setFoldedHunks((f) => {
                    const n = new Set(f);
                    if (n.has(i)) n.delete(i);
                    else n.add(i);
                    return n;
                  })
                }
                edits={edits}
                onEditLine={(line, text) => applyEdit(line, text)}
                blame={blame}
                selected={includedRows}
                excluded={excluded}
                // A block toggle is all-or-nothing: if every line of the block
                // is in, the click takes them all out.
                onToggleBlock={(block) => {
                  const t0 = performance.now();
                  // The block already knows its line numbers.
                  const { removed, added } = rowsLines(block.rows);
                  setExcluded((prev) => {
                    const total = removed.length + added.length;
                    const out =
                      removed.filter((n) => prev.removed.has(n)).length +
                      added.filter((n) => prev.added.has(n)).length;
                    const put = out < total;
                    const next = {
                      removed: new Set(prev.removed),
                      added: new Set(prev.added),
                    };
                    for (const n of removed) put ? next.removed.add(n) : next.removed.delete(n);
                    for (const n of added) put ? next.added.add(n) : next.added.delete(n);
                    log(
                      `toggle block: ${(performance.now() - t0).toFixed(1)}ms rows=${allRows.length} ` +
                        `keys=[${block.rows.map((r) => r.key).join(",")}] removed=[${[...next.removed]}] added=[${[...next.added]}]`,
                    );
                    return next;
                  });
                  window.setTimeout(() => log(`toggle painted: ${(performance.now() - t0).toFixed(1)}ms`), 0);
                }}
                onToggleRow={(row) => {
                  setExcluded((prev) => {
                    const next = { removed: new Set(prev.removed), added: new Set(prev.added) };
                    if (row.left) {
                      if (next.removed.has(row.left.line)) next.removed.delete(row.left.line);
                      else next.removed.add(row.left.line);
                    }
                    if (row.right) {
                      if (next.added.has(row.right.line)) next.added.delete(row.right.line);
                      else next.added.add(row.right.line);
                    }
                    return next;
                  });
                }}
              />
            ) : pane === "history" ? (
              <p className="empty center">
                {graphRows.length === 0 ? "没有可显示的提交。" : "右键一次提交，查看改动或从这里建分支。"}
              </p>
            ) : (
              <p className="empty center">载入中…</p>
            )}
          </div>
          {showTerm && active ? (
            <div className={termBig ? "term-host big" : "term-host"}>
              <Terminal
                path={active}
                onActivity={() => void refresh("keep")}
                autorun={demoCommand}
                onMaximize={() => setTermBig((v) => !v)}
                maximized={termBig}
              />
            </div>
          ) : null}
        </main>
      </div>
      {/* A status bar along the bottom, the way the reference client puts its
          footprint and its settings gear: numbers that are true at a glance and
          do not compete with the code. */}
      <footer className="status">
        <span className="st-item" title="本进程当前占用的内存">
          {mem != null ? `${mem.toFixed(0)} MB` : "—"}
        </span>
        {/* The open file's figures. The header carries the repository's, in the
            same shape, so this says which file it is about. */}
        {sides ? (
          <>
            <span className="st-sep" />
            <span className="st-scope">本文件</span>
            <StatFigures
              className="st-item"
              added={fileLines.added}
              removed={fileLines.removed}
              operations={semStat}
              blocks={Array.isArray(semStat?.hunks) ? semStat.hunks.length : undefined}
            />
          </>
        ) : null}
        {active ? (
          <>
            <span className="st-sep" />
            <span className="st-item">{active.split("/").pop()}</span>
          </>
        ) : null}
        <span className="spacer" />
        <button className="st-btn" onClick={() => setHelp(true)} title="快捷键一览（⌘/）">
          快捷键
        </button>
        <button className="st-btn" onClick={() => setPalette(true)} title="命令面板（⌘K）">
          命令
        </button>
        <button className="st-btn gear" onClick={() => setSettingsOpen(true)} title="设置（⌘,）">
          ⚙
        </button>
      </footer>
    </div>
  );
}
