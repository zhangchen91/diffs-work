/**
 * The Git actions a review client needs beyond committing: sync, amend, stash,
 * and finishing or abandoning a merge.
 *
 * DiffCode puts these in its menu bar; this puts them in one bar beside the
 * commit box, because they are the actions a person takes *while* reviewing and
 * a menu bar hides them. Each one reports what git said rather than failing
 * silently — a pull that cannot fast-forward, or a push with no upstream, is
 * information the reader needs, not an error to swallow.
 */
import * as React from "react";
import {
  gitAmend,
  gitFetch,
  gitMergeAbort,
  gitMergeContinue,
  gitPull,
  gitPush,
  gitStash,
  gitStashApply,
  gitStashDrop,
  gitStashes,
  type StashEntry,
} from "./git";

interface Props {
  path: string;
  /** A merge is in progress, so continue/abort apply. */
  merging: boolean;
  /** Called after anything that can change the working tree. */
  onChanged: () => void;
  /** Shown after an action, so the result is not lost. */
  onReport: (text: string, ok: boolean) => void;
}

export function GitActions({ path, merging, onChanged, onReport }: Props): React.ReactElement {
  const [stashes, setStashes] = React.useState<StashEntry[]>([]);
  const [showStashes, setShowStashes] = React.useState(false);
  const [busy, setBusy] = React.useState<string | null>(null);

  const loadStashes = React.useCallback(async () => {
    try {
      setStashes(await gitStashes(path));
    } catch {
      setStashes([]);
    }
  }, [path]);

  React.useEffect(() => {
    void loadStashes();
  }, [loadStashes]);

  /** Run one operation, report its output, and refresh if it may have changed files. */
  const run = async (name: string, op: () => Promise<{ output: string; ok: boolean }>, refresh = true) => {
    // One operation at a time: a second click on the running button would run
    // the command twice, and `git stash pop` twice drops another entry.
    if (busy !== null) return;
    setBusy(name);
    try {
      const out = await op();
      onReport(out.output || (out.ok ? "完成" : "没有输出"), out.ok);
      if (refresh) onChanged();
      await loadStashes();
    } catch (e) {
      onReport(String(e), false);
    } finally {
      setBusy(null);
    }
  };

  const disabled = () => busy !== null;

  return (
    <div className="git-actions">
      <div className="ga-row">
        <button className="ghost" disabled={disabled()} onClick={() => void run("fetch", () => gitFetch(path))}>
          {busy === "fetch" ? "获取中…" : "获取"}
        </button>
        <button className="ghost" disabled={disabled()} onClick={() => void run("pull", () => gitPull(path))}>
          {busy === "pull" ? "拉取中…" : "拉取"}
        </button>
        <button className="ghost" disabled={disabled()} onClick={() => void run("push", () => gitPush(path))}>
          {busy === "push" ? "推送中…" : "推送"}
        </button>
      </div>
      <div className="ga-row">
        <button className="ghost" disabled={disabled()} onClick={() => void run("amend", () => gitAmend(path))}>
          修订上次提交
        </button>
        <button className="ghost" disabled={disabled()} onClick={() => void run("stash", () => gitStash(path, ""))}>
          暂存工作区
        </button>
        <button className="ghost" onClick={() => setShowStashes((v) => !v)}>
          {showStashes ? "收起" : ` stash（${stashes.length}）`}
        </button>
      </div>
      {merging ? (
        <div className="ga-row">
          <button className="primary" disabled={disabled()} onClick={() => void run("continue", () => gitMergeContinue(path))}>
            完成合并
          </button>
          <button className="ghost" disabled={disabled()} onClick={() => void run("abort", () => gitMergeAbort(path))}>
            放弃合并
          </button>
        </div>
      ) : null}
      {showStashes ? (
        <div className="ga-stashes">
          {stashes.length === 0 ? (
            <p className="empty">没有 stash。</p>
          ) : (
            stashes.map((s) => (
              <div key={s.reference} className="ga-stash" title={s.message}>
                <span className="ga-stash-msg">{s.message}</span>
                <button className="link" onClick={() => void run(s.reference, () => gitStashApply(path, s.reference, false))}>
                  恢复
                </button>
                <button className="link" onClick={() => void run(`drop-${s.reference}`, () => gitStashDrop(path, s.reference))}>
                  删除
                </button>
              </div>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
