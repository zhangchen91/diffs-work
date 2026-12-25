/**
 * The repository's shell, under the diff.
 *
 * A command goes to the shell that was started in the repository, and its
 * output streams back. After each command the window refreshes the changes,
 * which is the point of having a terminal here at all: run the agent, and the
 * files it touched appear in the list beside it.
 */
import * as React from "react";
import { terminalClear, terminalRead, terminalSend, terminalStart } from "./git";

/** The shell pane. */
export function Terminal({
  path,
  onActivity,
  autorun,
  onMaximize,
  maximized,
}: {
  /** The repository the shell runs in. */
  path: string;
  /** Called after a command, so the caller can re-read the changes. */
  onActivity: () => void;
  /** A command to run once on open (`--demo` uses this so a screenshot proves
   *  the shell works instead of showing an empty pane). */
  autorun?: string;
  /** Toggle the pane between a strip and most of the window. */
  onMaximize?: () => void;
  maximized?: boolean;
}): React.ReactElement {
  const [text, setText] = React.useState("");
  const [line, setLine] = React.useState("");
  const [error, setError] = React.useState<string | null>(null);
  const [fontSize, setFontSize] = React.useState(12);
  /** Commands typed this session, oldest first, for ⌥↑ / ⌥↓. */
  const [history, setHistory] = React.useState<string[]>([]);
  const [histAt, setHistAt] = React.useState(-1);
  const lastGen = React.useRef(-1);
  const scroller = React.useRef<HTMLDivElement | null>(null);

  // Start the shell once per repository, then poll its transcript. The backend
  // also emits on every chunk; polling keeps the view correct even if an event
  // was missed while the window was hidden.
  React.useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    void (async () => {
      try {
        const first = await terminalStart(path);
        if (cancelled) return;
        setText(first.text);
        const poll = async () => {
          try {
            const next = await terminalRead(path);
            if (cancelled) return;
            if (next.generation !== lastGen.current) {
              lastGen.current = next.generation;
              setText(next.text);
            }
          } catch {
            /* the shell may be stopping; the next poll re-reads */
          }
          if (cancelled) return;
          timer = window.setTimeout(poll, 600);
        };
        void poll();
      } catch (e) {
        if (!cancelled) setError(String(e));
      }
    })();
    return () => {
      cancelled = true;
      if (timer) window.clearTimeout(timer);
    };
  }, [path]);

  React.useEffect(() => {
    const el = scroller.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [text]);

  // Run the demo command once, after the session exists.
  const ranAuto = React.useRef(false);
  React.useEffect(() => {
    if (!autorun || ranAuto.current) return;
    ranAuto.current = true;
    void (async () => {
      try {
        const result = await terminalSend(path, autorun);
        setText(result.text);
        lastGen.current = result.generation;
      } catch (e) {
        setError(String(e));
      }
    })();
  }, [autorun, path]);

  const run = async (command: string) => {
    if (!command.trim()) return;
    setLine("");
    // Remember it for ⌥↑; a repeated command moves up rather than piling up.
    setHistory((h) => (h[h.length - 1] === command ? h : [...h, command].slice(-200)));
    setHistAt(-1);
    try {
      // The command's output comes back with the call, so the panel updates
      // immediately instead of waiting for the next poll.
      const result = await terminalSend(path, command);
      setText(result.text);
      lastGen.current = result.generation;
      // A command can change the working tree; let the caller re-read it.
      onActivity();
    } catch (e) {
      setError(String(e));
    }
  };

  return (
    <div className="terminal">
      <div className="terminal-head">
        <span className="terminal-title">终端</span>
        <span className="terminal-path">{path}</span>
        <span className="spacer" />
        <button
          className="link"
          title="字号小一点"
          onClick={() => setFontSize((n) => Math.max(9, n - 1))}
        >
          A−
        </button>
        <button className="link" title="字号大一点" onClick={() => setFontSize((n) => Math.min(20, n + 1))}>
          A+
        </button>
        {onMaximize ? (
          <button className="link" title={maximized ? "还原终端高度" : "终端占满窗口"} onClick={onMaximize}>
            {maximized ? "还原" : "放大"}
          </button>
        ) : null}
        <button
          className="link"
          onClick={() => {
            void terminalClear(path).then(() => setText(""));
          }}
        >
          清空
        </button>
      </div>
      <div className="terminal-body" ref={scroller}>
        <pre className="terminal-out" style={{ fontSize }}>
          {text || "（等待 shell 输出…）"}
        </pre>
      </div>
      {error ? <div className="terminal-error">{error}</div> : null}
      <form
        className="terminal-input-row"
        onSubmit={(e) => {
          e.preventDefault();
          void run(line);
        }}
      >
        <span className="terminal-prompt">$</span>
        <input
          className="terminal-input"
          value={line}
          onChange={(e) => setLine(e.target.value)}
          placeholder="输入命令，回车执行（例如 git status）"
          spellCheck={false}
          onKeyDown={(e) => {
            // ⌥↑/⌥↓ walk the session's command history, like a shell.
            if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
              e.preventDefault();
              if (history.length === 0) return;
              const next =
                e.key === "ArrowUp"
                  ? Math.min(histAt < 0 ? history.length - 1 : histAt + 1, history.length - 1)
                  : histAt - 1;
              if (next < 0) {
                setHistAt(-1);
                setLine("");
              } else {
                setHistAt(next);
                setLine(history[history.length - 1 - next] ?? "");
              }
            }
          }}
        />
      </form>
    </div>
  );
}
