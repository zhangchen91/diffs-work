/**
 * Settings, and the shortcut editor.
 *
 * DiffCode puts these in a window of their own; this puts them in the same
 * overlay shell as the palette and the keymap, because three different ways to
 * show a list is how a small app ends up with four settings dialogs.
 *
 * Every setting here maps to a value the app already holds. Nothing is written
 * that the app does not read back, which is the failure mode of a settings page
 * written after the code: knobs that turn nothing.
 */
import * as React from "react";
import type { Command } from "./CommandPalette";

export interface Settings {
  theme: "dark" | "light";
  /** Unchanged lines kept around a change. */
  context: number;
  foldUnchanged: boolean;
  ignoreWhitespace: boolean;
  wrap: boolean;
  hideNoise: boolean;
  annotate: boolean;
  /** Minutes; 0 means "ask every time". */
  fontSize: number;
}

const ROWS: Array<{
  key: keyof Settings;
  label: string;
  hint: string;
  kind: "toggle" | "range";
}> = [
  { key: "foldUnchanged", label: "折叠未改动的行", hint: "关闭后整份文件都展开", kind: "toggle" },
  { key: "ignoreWhitespace", label: "忽略空白差异", hint: "缩进和行尾空格的变化不算改动", kind: "toggle" },
  { key: "wrap", label: "自动换行", hint: "长行折行而不是横向滚动", kind: "toggle" },
  { key: "annotate", label: "行标注", hint: "在行号旁显示最后是谁改的（git blame）", kind: "toggle" },
  { key: "hideNoise", label: "隐藏系统文件", hint: "不列出 .DS_Store、Thumbs.db 这类文件", kind: "toggle" },
  { key: "context", label: "上下文行数", hint: "每处改动上下各保留多少行（0 只显示改动本身）", kind: "range" },
];

export function SettingsSheet({
  settings,
  onChange,
  commands,
  onClose,
}: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  commands: Command[];
  onClose: () => void;
}): React.ReactElement {
  const [tab, setTab] = React.useState<"general" | "keys">("general");
  const bound = React.useMemo(() => commands.filter((c) => c.keys), [commands]);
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
    <div
      className="settings-panel"
      role="dialog"
      aria-label="设置"
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="sheet">
        <div className="sheet-head">
          <div className="sheet-tabs">
            <button className={"sheet-tab" + (tab === "general" ? " on" : "")} onClick={() => setTab("general")}>
              通用
            </button>
            <button className={"sheet-tab" + (tab === "keys" ? " on" : "")} onClick={() => setTab("keys")}>
              快捷键
            </button>
          </div>
          <button className="link" onClick={onClose}>
            关闭
          </button>
        </div>

        {tab === "general" ? (
          <div className="sheet-body">
            <div className="sheet-row">
              <div className="sr-label">
                主题
                <span className="sr-hint">浅色 / 深色，立即生效</span>
              </div>
              <div className="sr-value">
                <button
                  className={"seg" + (settings.theme === "dark" ? " on" : "")}
                  onClick={() => onChange({ theme: "dark" })}
                >
                  深色
                </button>
                <button
                  className={"seg" + (settings.theme === "light" ? " on" : "")}
                  onClick={() => onChange({ theme: "light" })}
                >
                  浅色
                </button>
              </div>
            </div>
            {ROWS.map((row) => (
              <div className="sheet-row" key={row.key}>
                <div className="sr-label">
                  {row.label}
                  <span className="sr-hint">{row.hint}</span>
                </div>
                <div className="sr-value">
                  {row.kind === "toggle" ? (
                    <button
                      className={"switch" + (settings[row.key] ? " on" : "")}
                      role="switch"
                      aria-checked={!!settings[row.key]}
                      onClick={() => onChange({ [row.key]: !settings[row.key] } as Partial<Settings>)}
                    >
                      <span />
                    </button>
                  ) : (
                    <label className="range">
                      <input
                        type="range"
                        min={0}
                        max={20}
                        value={settings.context}
                        onChange={(e) => onChange({ context: Number(e.target.value) })}
                      />
                      <span className="range-num">{settings.context}</span>
                    </label>
                  )}
                </div>
              </div>
            ))}
          </div>
        ) : (
          <div className="sheet-body">
            <p className="sheet-note">
              这些键都绑在命令面板的同一张表上，所以这里看到的就是实际生效的。
            </p>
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
        )}
      </div>
    </div>
  );
}
