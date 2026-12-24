/**
 * Go to file, and the shortcut cheat sheet.
 *
 * DiffCode has "Go to file" and "Find Action" as separate commands; this folds
 * both into the one palette-shaped overlay the app already uses, because a
 * second list with a second key handler is a second place for a shortcut to be
 * bound differently.
 */
import * as React from "react";
import type { Command } from "./CommandPalette";

/** Fuzzy subsequence match, the same rule the command palette uses. */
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

export function JumpToFile({
  files,
  onPick,
  onClose,
}: {
  files: string[];
  onPick: (file: string) => void;
  onClose: () => void;
}): React.ReactElement {
  const [query, setQuery] = React.useState("");
  const [index, setIndex] = React.useState(0);

  const shown = React.useMemo(() => files.filter((f) => matches(query, f)).slice(0, 200), [files, query]);
  React.useEffect(() => setIndex(0), [query]);

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette" onClick={(e) => e.stopPropagation()}>
        <input
          autoFocus
          className="palette-input"
          value={query}
          placeholder="跳转到文件…"
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") onClose();
            else if (e.key === "ArrowDown") {
              e.preventDefault();
              setIndex((i) => Math.min(i + 1, shown.length - 1));
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              setIndex((i) => Math.max(i - 1, 0));
            } else if (e.key === "Enter") {
              e.preventDefault();
              const f = shown[index];
              if (f) {
                onClose();
                onPick(f);
              }
            }
          }}
        />
        <div className="palette-list">
          {shown.length === 0 ? <p className="empty">没有匹配的文件。</p> : null}
          {shown.map((f, i) => (
            <button
              key={f}
              className={"palette-item" + (i === index ? " on" : "")}
              onMouseEnter={() => setIndex(i)}
              onClick={() => {
                onClose();
                onPick(f);
              }}
            >
              <span className="p-title">{f}</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

/** The shortcut sheet: every bound command, grouped, read from the same table. */
export function Keymap({
  commands,
  onClose,
}: {
  commands: Command[];
  onClose: () => void;
}): React.ReactElement {
  const bound = commands.filter((c) => c.keys);
  const groups = React.useMemo(() => {
    const map = new Map<string, Command[]>();
    for (const c of bound) {
      const list = map.get(c.group) ?? [];
      list.push(c);
      map.set(c.group, list);
    }
    return [...map.entries()];
  }, [bound]);

  return (
    <div className="palette-backdrop" onClick={onClose}>
      <div className="palette keymap" onClick={(e) => e.stopPropagation()}>
        <div className="keymap-head">快捷键</div>
        <div className="palette-list">
          {groups.map(([group, list]) => (
            <div key={group}>
              <div className="keymap-group">{group}</div>
              {list.map((c) => (
                <div key={c.id} className="keymap-row">
                  <span className="k-title">{c.title}</span>
                  <span className="k-keys">{c.keys}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
