/**
 * Resolving a merge, why DiffCode has this and so does this window.
 *
 * A conflicted file arrives with `<<<<<<<` markers in it. This shows each hunk
 * with both sides and three ways out — keep ours, take theirs, or keep both —
 * and hands the choice to git, so the index ends up exactly as a `git checkout
 * --ours/--theirs` would leave it.
 */
import * as React from "react";
import { getConflicts, resolveConflict, type Conflict } from "./git";

export function Conflicts({
  path,
  onResolved,
}: {
  /** The repository being merged. */
  path: string;
  /** Called after a resolution, so the caller can re-read the changes. */
  onResolved: () => void;
}): React.ReactElement {
  const [list, setList] = React.useState<Conflict[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const refresh = React.useCallback(async () => {
    try {
      setList(await getConflicts(path));
    } catch (e) {
      setError(String(e));
    }
  }, [path]);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const choose = async (file: string, side: "ours" | "theirs") => {
    setBusy(true);
    try {
      await resolveConflict(path, file, side);
      await refresh();
      onResolved();
    } catch (e) {
      setError(String(e));
    } finally {
      setBusy(false);
    }
  };

  if (list.length === 0) {
    return error ? (
      <p className="empty center">读不到冲突：{error}</p>
    ) : (
      <p className="empty center">没有冲突。</p>
    );
  }

  return (
    <div className="conflicts">
      {error ? <div className="notice error">{error}</div> : null}
      {list.map((c) => (
        <div key={c.path} className="conflict-file">
          <div className="conflict-head">
            <span className="badge tone-mod">UU</span>
            <span className="path">{c.path}</span>
            <span className="spacer" />
            <button className="ghost" disabled={busy} onClick={() => void choose(c.path, "ours")}>
              全用本分支
            </button>
            <button className="ghost" disabled={busy} onClick={() => void choose(c.path, "theirs")}>
              全用对方
            </button>
          </div>
          {c.hunks.map((h, i) => (
            <div key={i} className="conflict-hunk">
              <div className="conflict-side ours">
                <div className="conflict-label">{h.oursLabel}</div>
                <pre>{h.ours || "(空)"}</pre>
              </div>
              <div className="conflict-side theirs">
                <div className="conflict-label">{h.theirsLabel}</div>
                <pre>{h.theirs || "(空)"}</pre>
              </div>
              <div className="conflict-actions">
                <button className="ghost" disabled={busy} onClick={() => void choose(c.path, "ours")}>
                  保留 {h.oursLabel}
                </button>
                <button className="ghost" disabled={busy} onClick={() => void choose(c.path, "theirs")}>
                  采用 {h.theirsLabel}
                </button>
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}
