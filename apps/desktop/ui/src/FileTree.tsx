/**
 * The repository's files, with a search over their contents.
 *
 * Two views of the same list: a tree for finding a file by name, and `git grep`
 * results for finding one by what it says. Both come from the same backend call
 * family, so the tree and the search agree about what the repository contains —
 * including the ignored files, which are shown dimmed rather than hidden.
 */
import * as React from "react";
import { getTree, searchTree, type SearchHit, type TreeEntry } from "./git";
import { FileTypeIcon, FolderIcon } from "./FileIcon";

interface Props {
  path: string;
  onOpen: (file: string) => void;
  /** Show a flat path list instead of a tree. */
  flat?: boolean;
  /** Flip between the tree and the flat list. */
  onToggleFlat?: () => void;
  /** Bumped by the shell when the working tree may have moved. */
  revision?: number;
}

/** A directory node built from the flat path list. */
interface Node {
  name: string;
  path: string;
  dir: boolean;
  ignored: boolean;
  changed: boolean;
  /** Files changed anywhere under this node (itself included when it is a file). */
  changedCount: number;
  children: Node[];
}

function buildTree(entries: TreeEntry[]): Node[] {
  const root: Node = { name: "", path: "", dir: true, ignored: false, changed: false, changedCount: 0, children: [] };
  /** Find or create one child by name, inheriting the deepest entry's flags. */
  const child = (parent: Node, name: string, path: string, dir: boolean, entry: TreeEntry): Node => {
    const found = parent.children.find((c) => c.name === name);
    if (found) {
      // A directory row and its files both arrive; keep `dir` once seen.
      if (dir) found.dir = true;
      found.ignored = found.ignored || entry.ignored;
      found.changed = found.changed || entry.changed;
      return found;
    }
    const made: Node = { name, path, dir, ignored: entry.ignored, changed: entry.changed, changedCount: 0, children: [] };
    parent.children.push(made);
    return made;
  };

  for (const e of entries) {
    // `--directory` reports an ignored folder as `node_modules/`; the trailing
    // slash is what says it is a directory.
    const isDirRow = e.kind === "dir" || e.path.endsWith("/");
    const clean = e.path.replace(/\/$/, "");
    const parts = clean.split("/");
    let cur = root;
    parts.forEach((part, i) => {
      const last = i === parts.length - 1;
      const path = parts.slice(0, i + 1).join("/");
      cur = child(cur, part, path, last ? isDirRow : true, e);
    });
  }
  const tally = (n: Node): number => {
    if (!n.dir) {
      n.changedCount = n.changed ? 1 : 0;
      return n.changedCount;
    }
    n.changedCount = n.children.reduce((sum, c) => sum + tally(c), 0);
    return n.changedCount;
  };
  tally(root);

  const sort = (n: Node) => {
    n.children.sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
    n.children.forEach(sort);
  };
  sort(root);
  return root.children;
}

/** A directory node built from the flat path list. */

/**
 * A glyph per file kind.
 *
 * No icon font is bundled, and a tree of identical dots reads as a list of
 * anonymous rows; one character per family is enough to tell a stylesheet from a
 * lockfile at a glance.
 */
function fileGlyph(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (["ts", "tsx"].includes(ext)) return "◆";
  if (["js", "jsx", "mjs", "cjs"].includes(ext)) return "◇";
  if (["rs"].includes(ext)) return "⚙";
  if (["json", "lock", "toml", "yml", "yaml"].includes(ext)) return "≡";
  if (["md", "mdx"].includes(ext)) return "¶";
  if (["css", "scss"].includes(ext)) return "#";
  if (["html", "svg", "png", "jpg", "jpeg", "webp", "icns"].includes(ext)) return "◫";
  if (["docx", "xlsx", "pptx", "pdf"].includes(ext)) return "▤";
  if (["sh", "zsh", "bash"].includes(ext)) return "$";
  return "·";
}

export function FileTree({ path, onOpen, flat = false, onToggleFlat, revision = 0 }: Props): React.ReactElement {
  const [entries, setEntries] = React.useState<TreeEntry[]>([]);
  /** Build output and OS droppings, hidden unless asked for. */
  const [showNoise, setShowNoise] = React.useState(false);
  const [query, setQuery] = React.useState("");
  const [hits, setHits] = React.useState<SearchHit[] | null>(null);
  const [open, setOpen] = React.useState<Set<string>>(new Set());
  const [busy, setBusy] = React.useState(false);
  /** Why the tree could not be read, when it could not. */
  const [treeError, setTreeError] = React.useState<string | null>(null);

  // Re-read when the change list changes: that is the only signal this window
  // gets that the working tree moved, and without it a file created, deleted or
  // discarded since the last read is missing from (or present in) the tree until
  // the reader switches repositories.
  React.useEffect(() => {
    void getTree(path)
      .then((list) => {
        setEntries(list);
        setTreeError(null);
      })
      // An empty list and a failed read look identical in the pane, and the
      // second one means "we do not know" rather than "there is nothing".
      .catch((e) => {
        setEntries([]);
        setTreeError(String(e));
      });
  }, [path, revision]);

  const visible = React.useMemo(
    () =>
      showNoise
        ? entries
        : entries.filter(
            (e) =>
              !/(^|\/)(node_modules|dist|build|target|\.next|out|coverage|__pycache__|\.git)$/.test(
                e.path.replace(/\/$/, ""),
              ) && !/(^|\/)(\.DS_Store|Thumbs\.db|desktop\.ini)$/i.test(e.path),
          ),
    [entries, showNoise],
  );

  const tree = React.useMemo(() => buildTree(visible), [visible]);

  /** How far one level indents: a step that shrinks when the tree is deep. */
  const step = React.useMemo(() => {
    const deepest = Math.max(1, ...entries.map((e) => e.path.split("/").length));
    return Math.min(12, Math.max(5, Math.floor((240 * 0.3) / deepest)));
  }, [entries]);

  const runSearch = async () => {
    if (!query.trim()) {
      setHits(null);
      return;
    }
    setBusy(true);
    try {
      setHits(await searchTree(path, query));
    } catch {
      setHits([]);
    } finally {
      setBusy(false);
    }
  };

  const toggle = (p: string) =>
    setOpen((s) => {
      const next = new Set(s);
      if (next.has(p)) next.delete(p);
      else next.add(p);
      return next;
    });

  const render = (nodes: Node[], depth = 0): React.ReactElement[] =>
    nodes.flatMap((n) => {
      const row = (
        <button
          key={n.path}
          className={"ft-row" + (n.ignored ? " ignored" : "") + (n.changed ? " changed" : "")}
          style={{ paddingLeft: 8 + depth * step }}
          onClick={() => (n.dir ? toggle(n.path) : onOpen(n.path))}
          title={n.path}
        >
          {/* One guide per ancestor level: the eye follows a column of files
              far better with a rule than with empty space. */}
          {Array.from({ length: depth }, (_, i) => (
            <span key={i} className="ft-guide" style={{ width: step, minWidth: step }} />
          ))}
          {n.dir ? (
            <>
              <span className="ft-chevron">{open.has(n.path) ? "▾" : "▸"}</span>
              <FolderIcon size={13} />
            </>
          ) : (
            <>
              <span className="ft-chevron" />
              <FileTypeIcon name={n.name} size={13} />
            </>
          )}
          <span className="ft-name">{n.name}</span>
          {n.dir && n.changedCount > 0 ? (
            <span className="ft-count" title={`${n.changedCount} 个文件有改动`}>
              {n.changedCount}
            </span>
          ) : n.changed ? (
            <span className="ft-dot" />
          ) : null}
        </button>
      );
      if (!n.dir || !open.has(n.path)) return [row];
      return [row, ...render(n.children, depth + 1)];
    });

  return (
    <div className="ft">
      <form
        className="ft-search"
        onSubmit={(e) => {
          e.preventDefault();
          void runSearch();
        }}
      >
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="在文件内容里搜索（git grep）"
          spellCheck={false}
        />
        {hits ? (
          <button type="button" className="link" onClick={() => setHits(null)}>
            清除
          </button>
        ) : (
          <>
            <button
              type="button"
              className="link"
              title={flat ? "按目录层级显示" : "平铺显示全部路径"}
              onClick={() => onToggleFlat?.()}
            >
              {flat ? "树形" : "平铺"}
            </button>
            <button
              type="button"
              className="link"
              title="显示/隐藏 node_modules、dist 这类构建产物"
              onClick={() => setShowNoise((v) => !v)}
            >
              {showNoise ? "隐藏产物" : "显示产物"}
            </button>
          </>
        )}
      </form>
      <div className="ft-list">
        {hits ? (
          busy ? (
            <p className="empty">搜索中…</p>
          ) : hits.length === 0 ? (
            <p className="empty">没有匹配。</p>
          ) : (
            hits.map((h, i) => (
              <button
                key={`${h.path}:${h.line}:${i}`}
                className="ft-hit"
                onClick={() => onOpen(h.path)}
                title={`${h.path}:${h.line}`}
              >
                <span className="ft-hit-path">
                  {h.path}
                  <span className="ft-hit-line">:{h.line}</span>
                </span>
                <span className="ft-hit-text">{h.text}</span>
              </button>
            ))
          )
        ) : visible.length === 0 ? (
          <p className="empty" title={treeError ?? undefined}>
            {treeError ? "读不到文件树：" + treeError.split("\n")[0] : "没有文件。"}
          </p>
        ) : flat ? (
          visible
            .filter((e) => e.kind !== "dir")
            .map((e) => (
              <button key={e.path} className={"ft-row flat" + (e.changed ? " changed" : "")} onClick={() => onOpen(e.path)} title={e.path}>
                <span className="ft-name">{e.path}</span>
                {e.changed ? <span className="ft-dot" /> : null}
              </button>
            ))
        ) : (
          render(tree)
        )}
      </div>
    </div>
  );
}
