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
import { FileTree } from "./FileTree";
import { CommandPalette, keyLabel, type Command } from "./CommandPalette";
import { DocumentDiff, isDocument } from "./DocumentDiff";
import { runComparison, semToRichHunks, familyOf } from "@diffs/diff-ui";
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
function trimWhitespace(text: string): string {
  return text
    .split("\n")
    .map((l) => l.trim())
    .join("\n");
}

/**
 * Turn one file's two sides into the hunks the renderer takes.
 *
 * With `ignoreWhitespace` the comparison runs over the trimmed text but the rows
 * carry the original text, so a line that only moved left still shows its real
 * indentation when it *is* a change.
 */
function hunksOf(oldText: string, newText: string, context = 3, ignoreWhitespace = false): RichHunk[] {
  const result = ignoreWhitespace
    ? diffText(trimWhitespace(oldText), trimWhitespace(newText), context)
    : diffText(oldText, newText, context);
  const oldLines = ignoreWhitespace ? oldText.split("\n") : null;
  const newLines = ignoreWhitespace ? newText.split("\n") : null;
  return result.hunks.map((h) => ({
    header: h.header,
    // @diffs/diff-ui names the three row kinds `insert` / `delete` / `equal`
    // (and `move` for a relocated block); the engine's own names are
    // `add` / `del` / `equal`. Mapping them here is what tints a row: passing
    // the engine's names straight through renders every row colourless.
    lines: h.lines.map((l) => ({
      kind: l.kind === "equal" ? "equal" : l.kind === "del" ? "delete" : "insert",
      // The trimmed text drove the comparison; the original is what is shown.
      text:
        (l.kind === "del" ? oldLines?.[(l.oldLine ?? 1) - 1] : newLines?.[(l.newLine ?? 1) - 1]) ?? l.text,
      oldLine: l.oldLine ?? undefined,
      newLine: l.newLine ?? undefined,
    })),
  }));
}

/** A stable colour per repository, for its tile. */
function tileColour(seed: string): string {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return `hsl(${h % 360} 55% 45%)`;
}

/** `M ` → "M", `??` → "new", so the badge column stays one narrow glyph. */
function badgeOf(change: Change): string {
  if (change.untracked) return "new";
  const ch = change.status.trim();
  return ch === "" ? "M" : ch[0]!;
}

function badgeTone(badge: string): string {
  if (badge === "new") return "tone-new";
  if (badge === "D") return "tone-del";
  if (badge === "A") return "tone-add";
  return "tone-mod";
}

type Pane = "changes" | "history" | "files";

/**
 * Append a line to the app's diagnostic log.
 *
 * Module scope, not inside the component: `refresh` closes over it, and a
 * `const` declared after the callback it is used from is the classic
 * "Cannot access before initialization" the bundle fails with.
 */
function log(msg: string): void {
  void invoke("ui_log", { line: msg }).catch(() => {
    /* not in Tauri: the log is optional */
  });
}

export function App(): React.ReactElement {
  const [repos, setRepos] = React.useState<Repo[]>([]);
  const [active, setActive] = React.useState<string | null>(null);
  const [changes, setChanges] = React.useState<Change[]>([]);
  const [stage, setStageState] = React.useState<StageState>({ staged: [], unstaged: [] });
  const [selected, setSelected] = React.useState<string | null>(null);
  const [hunks, setHunks] = React.useState<RichHunk[] | null>(null);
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

  /** Groups that are folded in the rail. */
  const [folded, setFolded] = React.useState<Set<string>>(new Set());
  /** Filter text for the change list. */
  const [listFilter, setListFilter] = React.useState("");
  /** Draw the minimap beside the code. */
  const [minimap, setMinimap] = React.useState(true);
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
  const [context, setContext] = React.useState(3);
  /** Fold runs of unchanged lines down to `context` lines on each side. */
  const [foldUnchanged, setFoldUnchanged] = React.useState(true);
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
  const [semOn, setSemOn] = React.useState(true);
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
  const [excludedRows, setExcludedRows] = React.useState<Set<string>>(new Set());
  /** The two sides of the open file, kept so the diff can be re-run with more context. */
  const [sides, setSides] = React.useState<{ oldText: string; newText: string } | null>(null);
  const [expandedAll, setExpandedAll] = React.useState(false);
  /** The raw bytes of a document pair (docx/xlsx/pptx/pdf), when the open file is one. */
  const [docPair, setDocPair] = React.useState<{ old: string; new: string } | null>(null);

  const ready = inTauri();

  /** Re-read the sidebar, the active repository's changes and its index state. */
  const refresh = React.useCallback(
    async (pick: "keep" | "first" = "first") => {
      if (!ready) return;
      try {
        const list = await describeAll();
        log(`describe_all -> ${list.length} repos`);
        setRepos(list);
        const current = active ?? list[0]?.path ?? null;
        setActive(current);
        if (!current) return;
        const [next, state, logRows, br, g] = await Promise.all([
          listChanges(current),
          getStageState(current),
          getLog(current),
          getBranches(current),
          getGraph(current),
        ]);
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
        if (!cancelled) setBlame(rows);
      } catch {
        if (!cancelled) setBlame(null);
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

  // Re-run the diff of the open file when the whitespace rule flips.
  React.useEffect(() => {
    if (sides && selected) setHunks(hunksOf(sides.oldText, sides.newText, 3, ignoreWhitespace));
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
        if (isDocument(selected)) {
          // A document goes through the engine's own reader: bytes, not text.
          const pair = await readFileDiffBytes(active, selected);
          if (cancelled) return;
          setDocPair({ old: pair.oldBase64, new: pair.newBase64 });
          setBinary(false);
          setHunks([]);
          setSides(null);
          return;
        }
        setDocPair(null);
        const diff = await readFileDiff(active, selected);
        // A code file gets the engine's semantic pass as well as the line diff:
        // that is what marks a block as moved or reformatted, and what makes the
        // desktop pane show the same thing the website does for the same file.
        if (!diff.binary && familyOf(selected) === "code" && semOn) {
          try {
            const engine = await loadRustEngine();
            if (engine) {
              const out = await runComparison(
                {
                  old: { name: selected, text: diff.oldText },
                  new: { name: selected, text: diff.newText },
                  family: "code",
                  name: selected,
                },
                engine,
              );
              if (out.sem && !cancelled) {
                setHunks(semToRichHunks(out.sem));
                setSides({ oldText: diff.oldText, newText: diff.newText });
                log(`semantic: ${out.sem.hunks.length} hunks`);
                return;
              }
            }
          } catch (e) {
            log(`semantic failed: ${String(e)}`);
          }
        }
        if (cancelled) return;
        setBinary(diff.binary);
        setSides({ oldText: diff.oldText, newText: diff.newText });
        setExpandedAll(false);
        setHunks(diff.binary ? [] : hunksOf(diff.oldText, diff.newText, 3, ignoreWhitespace));
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [active, selected]);

  const selectRepo = async (path: string) => {
    setActive(path);
    setSelected(null);
    try {
      const [next, state, logRows, br, g] = await Promise.all([
        listChanges(path),
        getStageState(path),
        getLog(path),
        getBranches(path),
        getGraph(path),
      ]);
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
      await setStage(active, path, staged);
      setStageState(await getStageState(active));
    } catch (e) {
      setError(String(e));
    }
  };

  const doCommit = async () => {
    if (!active) return;
    // Lines ticked in the view are staged now, one patch, so the commit takes
    // exactly what the reader picked — the rest stays in the working tree.
    if (selected && excludedRows.size > 0 && changes.some((c) => c.path === selected)) {
      try {
        // Stage everything except what was unticked.
        await stageLines(active, selected, [...excludedRows], true);
        setExcludedRows(new Set());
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
      { id: "view.context3", title: "上下文行：3", group: "视图", run: () => setContext(3) },
      { id: "view.context10", title: "上下文行：10", group: "视图", run: () => setContext(10) },
      {
        id: "view.fold",
        title: foldUnchanged ? "关闭折叠（展开全部）" : "开启折叠未改动行",
        group: "视图",
        keys: "⌘⇧E",
        run: () => setFoldUnchanged((v) => !v),
      },
      { id: "view.expand", title: "展开全部未改动行", group: "视图", run: () => {
        if (sides && selected) setHunks(hunksOf(sides.oldText, sides.newText, Number.MAX_SAFE_INTEGER));
      }, enabled: !!sides },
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
      { id: "git.compare", title: "与分支比较…", group: "Git", run: () => {}, enabled: false },
      { id: "git.delete", title: "删除新增的文件…", group: "Git", run: () => void deleteNew(), enabled: !!active },
      { id: "git.graph", title: "提交图谱", group: "Git", run: () => setPane("history") },
      { id: "git.history", title: "当前文件的提交历史", group: "Git", run: () => { const m = commandsRef.current?.find((c) => c.id === "git.fileHistory"); m?.run(); }, enabled: !!selected },
      { id: "git.remotes", title: "显示远端…", group: "Git", run: () => void showRemotes(), enabled: !!active },
      { id: "git.rollback", title: "回滚（丢掉这个文件的改动）", group: "Git", run: () => void act("revert"), enabled: !!selected },
      { id: "git.stashes", title: "stash 列表", group: "Git", run: () => setNotice("见提交框上方的 stash 列表"), enabled: !!active },
      { id: "git.merge", title: "合并分支到当前…", group: "Git", run: () => {}, enabled: false },
      { id: "view.graph", title: "显示/隐藏提交图谱", group: "视图", run: () => setPane("history") },
      { id: "view.log", title: "提交历史", group: "视图", run: () => setPane("history") },
      { id: "view.projects", title: "仓库侧栏", group: "视图", keys: "⌘⇧S", run: () => setShowSidebar((v) => !v) },
      { id: "view.viewer", title: "diff 面板", group: "视图", run: () => setDiffOnly((v) => !v) },
      { id: "view.whitespace", title: "忽略空白差异", group: "视图", keys: "⌘⇧W", run: () => setIgnoreWhitespace((v) => !v), enabled: !!selected },
      { id: "view.wrap", title: "自动换行", group: "视图", keys: "⌥Z", run: () => setWrap((v) => !v) },
      { id: "view.minimap", title: "小地图", group: "视图", run: () => setMinimap((v) => !v) },
      { id: "view.markdown", title: "Markdown 视图切换", group: "视图", run: () => setNotice("Markdown 文件用渲染/源码切换"), enabled: false },
      { id: "nav.action", title: "命令面板…", group: "导航", keys: "⌘K", run: () => setPalette(true) },
      { id: "nav.everywhere", title: "随处搜索…", group: "导航", run: () => { setPane("files"); }, enabled: !!active },
      { id: "nav.locate", title: "定位当前文件", group: "导航", run: () => { if (selected) setPane("changes"); }, enabled: !!selected },
      { id: "nav.outline", title: "大纲…", group: "导航", run: () => setNotice("大纲视图尚未实现"), enabled: false },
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
  }, [theme, active, stage.staged.length, branches, sides, selected, annotate, merging, changes, foldUnchanged, semOn, aliases, repos, undoStack]);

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
  const includedRows = React.useMemo<Set<string>>(() => {
    const all = new Set<string>();
    // `hunks` is null until a file loads (and stays null for a document).
    for (const h of hunks ?? []) {
      for (const l of h.lines) {
        if (l.kind !== "equal") all.add(`${l.oldLine ?? ""}:${l.newLine ?? ""}`);
      }
    }
    for (const k of excludedRows) all.delete(k);
    return all;
  }, [hunks, excludedRows]);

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
      setSides({ ...sides, newText: next });
      setHunks(hunksOf(sides.oldText, next, 3, ignoreWhitespace));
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
        .filter((c) => !noMarker || c.additions > 0 || c.deletions > 0),
    [changes, hideNoise, listFilter, noMarker],
  );

  const total = listed.reduce(
    (acc, c) => ({ add: acc.add + c.additions, del: acc.del + c.deletions }),
    { add: 0, del: 0 },
  );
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
      </div>

  );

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
        <span className="totals">
          <span className="add">+{total.add}</span>
          <span className="del">−{total.del}</span>
        </span>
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
              { label: "移除这个仓库", run: () => void removeRepo(repoMenu.path).then(() => refresh("keep")) },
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
          settings={{ theme, context, foldUnchanged, ignoreWhitespace, wrap, hideNoise, annotate, fontSize: context }}
          onChange={(patch) => {
            if (patch.theme) setTheme(patch.theme);
            if (patch.context !== undefined) setContext(patch.context);
            if (patch.foldUnchanged !== undefined) setFoldUnchanged(patch.foldUnchanged);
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
            <button
              className={"tab" + (pane === "files" ? " on" : "")}
              onClick={() => setPane("files")}
            >
              文件
            </button>
            <span className="spacer" />
            {active ? (
              <button
                className="link"
                onClick={() => {
                  void removeRepo(active).then(setRepos);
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
          {pane === "files" ? (
            <FileTree
              path={active ?? ""}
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
                {listed.map((c) => (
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
                    <span className={"badge " + badgeTone(badgeOf(c))}>{badgeOf(c)}</span>
                    {/* Directory in the muted colour, name in the bright one:
                        when a narrow list has to cut a path, what is cut is the
                        part you can guess from. */}
                    <span className="path">
                      {c.path.includes("/") ? (
                        <>
                          <span className="path-dir" title={c.path}>
                            {c.path.slice(0, c.path.lastIndexOf("/") + 1)}
                          </span>
                          <span className="path-name">{c.path.slice(c.path.lastIndexOf("/") + 1)}</span>
                        </>
                      ) : (
                        <span className="path-name">{c.path}</span>
                      )}
                    </span>
                    <span className="stat">
                      {c.additions > 0 ? <span className="add">+{c.additions}</span> : null}
                      {c.deletions > 0 ? <span className="del">−{c.deletions}</span> : null}
                    </span>
                  </div>
                ))}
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
          ) : (
            graphRows.length === 0 ? (
              <p className="empty center">
                {active ? "没有可显示的提交。" : "先添加一个仓库。"}
                {history.length > 0 ? ` （日志读到 ${history.length} 条，图未生成）` : ""}
              </p>
            ) : (
              <GitGraph rows={graphRows} selected={commitSel} onSelect={setCommitSel} />
            )
          )}
        </section>
        <div className="splitter" onMouseDown={startDrag("list")} title="拖动调整列表宽度" />

        <main className="diff">
          {selected ? (
            <div className="diff-bar">
              <span className="diff-path">{selected}</span>
              <span className="spacer" />
              <div className="seg">
                <button className={mode === "split" ? "on" : ""} onClick={() => setMode("split")}>并排</button>
                <button className={mode === "unified" ? "on" : ""} onClick={() => setMode("unified")}>统一</button>
              </div>
              <button
                className={"ghost" + (wrap ? " on" : "")}
                onClick={() => setWrap((v) => !v)}
                title="长行自动换行，而不是横向滚动"
              >
                换行
              </button>
              <button
                className={"ghost" + (ignoreWhitespace ? " on" : "")}
                onClick={() => setIgnoreWhitespace((v) => !v)}
                title="比较时忽略缩进和行尾空格"
              >
                忽略空白
              </button>
              <button
                className={"ghost" + (annotate ? " on" : "")}
                onClick={() => setAnnotate((v) => !v)}
                title="标注每一行最后是谁改的（git blame）"
              >
                标注
              </button>
              <button
                className={"ghost" + (foldUnchanged ? " on" : "")}
                onClick={() => setFoldUnchanged((v) => !v)}
                title="是否把未改动的行折叠起来（关闭后整份文件都展开）"
              >
                折叠
              </button>
              <label className="ctx" title="每处改动保留多少行上下文；更少的行会折叠起来">
                上下文
                <select value={context} onChange={(e) => setContext(Number(e.target.value))}>
                  {/* The reference client allows 0…20; 0 shows only the changed lines. */}
                  {Array.from({ length: 21 }, (_, n) => n).map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
              </label>
              <button className="primary" onClick={() => void act("keep")} disabled={busy}>
                保留
              </button>
              <button className="ghost" onClick={() => void act("revert")} disabled={busy}>
                回退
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
                          setSides({ oldText: d.oldText, newText: d.newText });
                          setHunks(d.binary ? [] : hunksOf(d.oldText, d.newText, 3, ignoreWhitespace));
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
            {!selected ? (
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
                context={foldUnchanged ? context : Number.MAX_SAFE_INTEGER}
                theme={theme}
                annotate={annotate}
                wrap={wrap}
                minimap={minimap}
                edits={edits}
                onEditLine={(line, text) => applyEdit(line, text)}
                blame={blame}
                selected={includedRows}
                onToggleHunk={(keys) => {
                  // A block tick is all-or-nothing: if every line is already in,
                  // unticking the block takes them all out.
                  setExcludedRows((prev) => {
                    const next = new Set(prev);
                    const allIn = keys.every((k) => !next.has(k));
                    for (const k of keys) {
                      if (allIn) next.add(k);
                      else next.delete(k);
                    }
                    return next;
                  });
                }}
                onExpandAll={() => {
                  if (!sides) return;
                  // One hunk covering everything: the "N lines hidden" rows are gone.
                  setExpandedAll(true);
                  setHunks(hunksOf(sides.oldText, sides.newText, Number.MAX_SAFE_INTEGER));
                }}
                onToggleRow={(key) =>
                  setExcludedRows((prev) => {
                    const next = new Set(prev);
                    if (next.has(key)) next.delete(key);
                    else next.add(key);
                    return next;
                  })
                }
              />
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
        <span className="st-sep" />
        <span className="st-item">{listed.length} 个改动</span>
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
