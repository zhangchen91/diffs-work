/**
 * The command palette.
 *
 * Everything this window can do, in one searchable list: the panes, the views,
 * the branch and commit actions, the theme. DiffCode has the same idea with 116
 * commands; this carries what the app actually implements, and each entry is
 * the one place its shortcut is declared — the palette and the key handler read
 * the same table, so a shortcut can never be documented one way and bound
 * another.
 */
import * as React from "react";

export interface Command {
  /** Stable id, also the prefix for its shortcut. */
  id: string;
  title: string;
  group: string;
  /** `⌘K`-style label shown beside the title; also what the key handler matches. */
  keys?: string;
  run: () => void;
  /** False when the command does not apply right now. */
  enabled?: boolean;
}

/** Normalise a keydown into the same shape the `keys` labels use. */
export function keyLabel(e: KeyboardEvent): string {
  const parts: string[] = [];
  if (e.metaKey) parts.push("⌘");
  if (e.ctrlKey) parts.push("⌃");
  if (e.altKey) parts.push("⌥");
  if (e.shiftKey) parts.push("⇧");
  const k = e.key;
  if (["Meta", "Control", "Alt", "Shift"].includes(k)) return "";
  const named: Record<string, string> = {
    Escape: "Esc",
    Enter: "↵",
    Backspace: "⌫",
    Tab: "⇥",
    ArrowUp: "↑",
    ArrowDown: "↓",
    ArrowLeft: "←",
    ArrowRight: "→",
  };
  parts.push(named[k] ?? k.toUpperCase());
  return parts.join("");
}

/** Fuzzy match: every character of the query appears in order. */
function matches(query: string, text: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  let i = 0;
  for (const ch of t) {
    if (ch === q[i]) i += 1;
    if (i === q.length) return true;
  }
  return false;
}

export function CommandPalette({
  commands,
  onClose,
}: {
  commands: Command[];
  onClose: () => void;
}): React.ReactElement {
  const [query, setQuery] = React.useState("");
  const [index, setIndex] = React.useState(0);
  const listRef = React.useRef<HTMLDivElement | null>(null);

  const shown = React.useMemo(
    () => commands.filter((c) => c.enabled !== false && matches(query, `${c.group} ${c.title}`)),
    [commands, query],
  );

  React.useEffect(() => setIndex(0), [query]);

  const runAt = (i: number) => {
    const cmd = shown[i];
    if (!cmd) return;
    onClose();
    cmd.run();
  };

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus
          className="palette-input"
          value={query}
          placeholder="输入命令名…"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              onClose();
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, shown.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              runAt(index);
            }
          }}
        />
        <div className="palette-list" ref={listRef}>
          {shown.length === 0 ? <p className="empty">没有匹配的命令。</p> : null}
          {shown.map((c, i) => (
            <button
              key={c.id}
              className={"palette-item" + (i === index ? " on" : "")}
              onMouseEnter={() => setIndex(i)}
              onClick={() => runAt(i)}
            >
              <span className="p-group">{c.group}</span>
              <span className="p-title">{c.title}</span>
              {c.keys ? <span className="p-keys">{c.keys}</span> : null}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
