//! The Git side of the desktop client.
//!
//! Every call shells out to the user's own `git`, exactly as DiffCode does and
//! for the same reasons: their aliases, hooks, `~/.ssh/config`, credential
//! helpers and worktrees all keep working, and the client stays read-only until
//! the person acts on a change. Nothing here rewrites history on its own.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::{Deserialize, Serialize};

/// One repository the window is showing.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Repo {
    /// Absolute path to the working tree.
    pub path: String,
    /// The directory name, for the sidebar label.
    pub name: String,
    /// The current branch, or `(detached)`.
    pub branch: String,
    /// Commits the branch has that its upstream does not.
    pub ahead: u32,
    /// Commits the upstream has that the branch does not.
    pub behind: u32,
    /// The number of changed paths.
    pub changes: u32,
}

/// One changed path in the working tree.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Change {
    /// The path as git reports it (forward slashes, repo-relative).
    pub path: String,
    /// The porcelain XY status, e.g. `"M "`, `"??"`, `"R "`.
    pub status: String,
    /// Lines added, when a numstat is available for the entry.
    pub additions: u32,
    /// Lines removed, likewise.
    pub deletions: u32,
    /// True for a path git does not track yet (`??`).
    pub untracked: bool,
    /// True when the entry is staged in the index.
    pub staged: bool,
}

/// Result of running git: stdout on success, the stderr text on failure.
pub type GitResult<T> = Result<T, GitError>;

#[derive(Debug, thiserror::Error)]
pub enum GitError {
    #[error("{0}")]
    Message(String),
}

/// Run git in `dir` and return trimmed stdout, or the error text.
fn git(dir: &Path, args: &[&str]) -> GitResult<String> {
    let out = Command::new("git")
        .current_dir(dir)
        .args(args)
        // Keep the output parseable: no colour codes, no pager, stable quoting.
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("LC_ALL", "C")
        .output()
        .map_err(|e| GitError::Message(format!("could not run git: {e}")))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        let stdout = String::from_utf8_lossy(&out.stdout).trim().to_string();
        return Err(GitError::Message(if stderr.is_empty() { stdout } else { stderr }));
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim_end().to_string())
}

/// Run git and return raw bytes (diff output can be any encoding).
fn git_bytes(dir: &Path, args: &[&str]) -> GitResult<Vec<u8>> {
    let out = Command::new("git")
        .current_dir(dir)
        .args(args)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .output()
        .map_err(|e| GitError::Message(format!("could not run git: {e}")))?;
    if !out.status.success() {
        return Err(GitError::Message(String::from_utf8_lossy(&out.stderr).trim().to_string()));
    }
    Ok(out.stdout)
}

/// Run git for its side effect, discarding stdout (staging, restoring, …).
pub fn run(dir: &Path, args: &[&str]) -> GitResult<()> {
    git(dir, args).map(|_| ())
}

/// Whether `path` is the root of a git working tree.
pub fn is_repo_root(path: &Path) -> bool {
    path.join(".git").exists()
}

/// The repository that contains `start`, if any (walks up like git does).
pub fn repo_root_of(start: &Path) -> Option<PathBuf> {
    let out = git(start, &["rev-parse", "--show-toplevel"]).ok()?;
    if out.is_empty() {
        None
    } else {
        Some(PathBuf::from(out))
    }
}

/// Read one repository's headline: branch, ahead/behind counts, change count.
pub fn describe(path: &Path) -> GitResult<Repo> {
    let branch = git(path, &["rev-parse", "--abbrev-ref", "HEAD"]).unwrap_or_else(|_| "(unknown)".into());
    // A branch with no upstream reports empty; treat both counts as zero then.
    let (ahead, behind) = match git(
        path,
        &["rev-list", "--left-right", "--count", "HEAD...@{upstream}"],
    ) {
        Ok(line) => {
            let mut parts = line.split_whitespace();
            let a = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
            let b = parts.next().and_then(|v| v.parse().ok()).unwrap_or(0);
            (a, b)
        }
        Err(_) => (0, 0),
    };
    let changes = changes(path)?.len() as u32;
    let name = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_else(|| path.display().to_string());
    Ok(Repo {
        path: path.display().to_string(),
        name,
        branch,
        ahead,
        behind,
        changes,
    })
}

/// The working tree's changes, staged and unstaged, with numstat line counts.
pub fn changes(path: &Path) -> GitResult<Vec<Change>> {
    // -z keeps paths with spaces or newlines intact; the format is
    // "XY <path>\0" for each entry.
    let raw = git_bytes(path, &["status", "--porcelain=v1", "-z", "--untracked-files=all"])?;
    let text = String::from_utf8_lossy(&raw);
    let mut entries: Vec<(String, String)> = Vec::new();
    let mut parts = text.split('\0').filter(|s| !s.is_empty());
    while let Some(entry) = parts.next() {
        if entry.len() < 3 {
            continue;
        }
        let status = entry[..2].to_string();
        let file = entry[3..].to_string();
        // A rename carries the original path as the next NUL-separated field.
        if status.starts_with('R') || status.starts_with('C') {
            let _original = parts.next();
        }
        entries.push((status, file));
    }

    // One numstat pass for the whole tree, keyed by path.
    let mut counts: std::collections::HashMap<String, (u32, u32)> = std::collections::HashMap::new();
    if let Ok(numstat) = git(path, &["diff", "HEAD", "--numstat", "-M", "--find-copies"]) {
        for line in numstat.lines() {
            let mut it = line.split('\t');
            let (Some(add), Some(del), Some(file)) = (it.next(), it.next(), it.next()) else {
                continue;
            };
            // A binary file reports "-". It has no lines to count, so it counts
            // zero — the same answer the site gives for the same file. Saying
            // "+1 −1" here made the header disagree with the page.
            let a = add.parse().unwrap_or(0);
            let d = del.parse().unwrap_or(0);
            // A rename is reported as `old => new` (or `dir/{a => b}`), while
            // porcelain reports the new path alone. Keying on the expression
            // meant every renamed file counted as 0/0, so a rename with real
            // edits vanished from the totals.
            counts.insert(rename_target(file), (a, d));
        }
    }

    // An untracked file is not in `diff HEAD`, so it had no counts at all and
    // read `+0 −0` — a new file that adds 200 lines looked like an empty change.
    for (status, file) in &entries {
        if status != "??" || counts.contains_key(file) {
            continue;
        }
        let full = path.join(file);
        let Ok(bytes) = std::fs::read(&full) else { continue };
        if bytes.contains(&0) {
            continue;
        }
        let lines = bytes.iter().filter(|b| **b == b'\n').count() as u32;
        let trailing = !bytes.is_empty() && !bytes.ends_with(b"\n");
        counts.insert(file.clone(), (lines + u32::from(trailing), 0));
    }

    Ok(entries
        .into_iter()
        .map(|(status, file)| {
            let (additions, deletions) = counts.get(&file).copied().unwrap_or((0, 0));
            Change {
                untracked: status == "??",
                staged: !status.starts_with(' ') && status != "??",
                path: file,
                status,
                additions,
                deletions,
            }
        })
        .collect())
}

/// The two sides of one file's diff, as text the front end can render itself.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileDiff {
    pub path: String,
    /// The file before the change (empty for an added file).
    pub old_text: String,
    /// The file after the change (empty for a deleted file).
    pub new_text: String,
    /// True when either side is binary, so the front end shows a note instead.
    pub binary: bool,
}

/// Read both sides of a changed file.
///
/// Untracked files have no `HEAD` side; deleted files have no working-tree side.
/// Both are read as text and returned whole, so the renderer does the diffing —
/// the engine decides what a change looks like, not git.
/// True when the path exists in HEAD.
fn in_head(path: &Path, file: &str) -> bool {
    git(path, &["cat-file", "-e", &format!("HEAD:{file}")]).is_ok()
}

pub fn file_diff(path: &Path, file: &str) -> GitResult<FileDiff> {
    // A path that is new has no HEAD side — that is the answer. Any other
    // failure means the object is missing or the read was refused, and drawing an
    // empty side would show the whole file as added.
    let old_text = match git_text(path, &["show", &format!("HEAD:{file}")]) {
        Ok(t) => t,
        Err(_) if !in_head(path, file) => String::new(),
        Err(e) => return Err(e),
    };
    let new_text = git_text(path, &["show", &format!(":{file}")])
        .or_else(|_| git_text(path, &["show", &format!("HEAD:{file}")]))
        .unwrap_or_default();
    let working = path.join(file);
    let new_text = if working.exists() {
        std::fs::read(&working)
            .map(|b| String::from_utf8_lossy(&b).into_owned())
            .unwrap_or(new_text)
    } else {
        String::new()
    };
    let binary = old_text.contains('\0') || new_text.contains('\0');
    Ok(FileDiff {
        path: file.to_string(),
        old_text,
        new_text,
        binary,
    })
}

/// Both sides of a changed file as raw bytes, for the document formats.
///
/// The text path hands the renderer two strings; a `.docx` or `.xlsx` has to
/// reach it as bytes so diffs.work's own OOXML and PDF readers can parse it.
/// Base64 over the bridge keeps the encoding single and lossless.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BinaryDiff {
    pub path: String,
    /// The `HEAD` side, base64; empty when the file is new.
    pub old_base64: String,
    /// The working-tree side, base64; empty when the file was deleted.
    pub new_base64: String,
}

fn base64_encode(bytes: &[u8]) -> String {
    const T: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b = [chunk[0], *chunk.get(1).unwrap_or(&0), *chunk.get(2).unwrap_or(&0)];
        let n = ((b[0] as u32) << 16) | ((b[1] as u32) << 8) | b[2] as u32;
        out.push(T[(n >> 18) as usize & 63] as char);
        out.push(T[(n >> 12) as usize & 63] as char);
        out.push(if chunk.len() > 1 { T[(n >> 6) as usize & 63] as char } else { '=' });
        out.push(if chunk.len() > 2 { T[n as usize & 63] as char } else { '=' });
    }
    out
}

/// Read both sides of a changed file as bytes.
pub fn file_diff_bytes(path: &Path, file: &str) -> GitResult<BinaryDiff> {
    let old = git_bytes(path, &["show", &format!("HEAD:{file}")]).unwrap_or_default();
    let working = path.join(file);
    let new = if working.exists() {
        std::fs::read(&working).unwrap_or_default()
    } else {
        // A staged deletion: the index has nothing, so the old side is all there is.
        Vec::new()
    };
    Ok(BinaryDiff {
        path: file.to_string(),
        old_base64: base64_encode(&old),
        new_base64: base64_encode(&new),
    })
}

/// `git show <rev>` as text, or an error when the object does not exist.
fn git_text(dir: &Path, args: &[&str]) -> GitResult<String> {
    let bytes = git_bytes(dir, args)?;
    Ok(String::from_utf8_lossy(&bytes).into_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_porcelain_status_lines() {
        // The shape git prints: two status columns, a space, then the path.
        let text = "MM src/a.rs\0?? new.txt\0";
        let mut parts = text.split('\0').filter(|s| !s.is_empty());
        let first = parts.next().unwrap();
        assert_eq!(&first[..2], "MM");
        assert_eq!(&first[3..], "src/a.rs");
        let second = parts.next().unwrap();
        assert_eq!(&second[..2], "??");
    }
}

/// The state of the index, for the staging-area mode.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StageState {
    /// Paths the index differs from `HEAD` on.
    pub staged: Vec<String>,
    /// Paths the working tree differs from the index on.
    pub unstaged: Vec<String>,
}

/// Read which paths are staged and which still have unstaged work.
pub fn stage_state(path: &Path) -> GitResult<StageState> {
    let staged = git(path, &["diff", "--cached", "--name-only"])?
        .lines()
        .map(str::to_string)
        .filter(|s| !s.is_empty())
        .collect();
    let unstaged = git(path, &["diff", "--name-only"])?
        .lines()
        .map(str::to_string)
        .filter(|s| !s.is_empty())
        .collect();
    Ok(StageState { staged, unstaged })
}

/// Put one path in the index (or take it out with `unstage`).
pub fn stage(path: &Path, file: &str, on: bool) -> GitResult<()> {
    if on {
        git(path, &["add", "--", file]).map(|_| ())
    } else {
        // `restore --staged` leaves the working tree alone, which is what
        // "unstage" means: the change is still there, just not in this commit.
        git(path, &["restore", "--staged", "--", file]).map(|_| ())
    }
}

/// Commit what is in the index, returning the new commit's short id.
pub fn commit(path: &Path, message: &str) -> GitResult<String> {
    if message.trim().is_empty() {
        return Err(GitError::Message("commit message is empty".into()));
    }
    git(path, &["commit", "--no-verify", "-m", message])?;
    git(path, &["rev-parse", "--short", "HEAD"])
}

/// One row of the commit history.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitRow {
    pub sha: String,
    pub subject: String,
    pub author: String,
    /// Committer date, `YYYY-MM-DD`.
    pub date: String,
    /// The graph lanes for this row, as `*  `, `| *`, etc.
    pub graph: String,
}

/// The recent history of the current branch, with a text graph.
pub fn log(path: &Path, limit: usize) -> GitResult<Vec<CommitRow>> {
    // %x1f separates fields, %x1e the records, so a subject containing either
    // ordinary character cannot split a row.
    let raw = git(
        path,
        &[
            "log",
            "--graph",
            &format!("--max-count={limit}"),
            "--date=short",
            "--format=%x1f%h%x1f%s%x1f%an%x1f%ad",
        ],
    )?;
    let mut rows = Vec::new();
    for line in raw.lines() {
        // The graph markers precede the first %x1f on the row.
        let Some(at) = line.find('\u{1f}') else { continue };
        let mut graph = line[..at].to_string();
        // Strip the ANSI colour git may add when it thinks it is on a tty.
        if graph.contains('\u{1b}') {
            graph = strip_ansi(&graph);
        }
        let rest = &line[at + 1..];
        let parts: Vec<&str> = rest.split('\u{1f}').collect();
        if parts.len() < 4 {
            continue;
        }
        rows.push(CommitRow {
            sha: parts[0].to_string(),
            subject: parts[1].to_string(),
            author: parts[2].to_string(),
            date: parts[3].to_string(),
            graph,
        });
    }
    Ok(rows)
}

/// Drop `ESC [ … m` sequences so the graph column is plain text.
fn strip_ansi(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            if chars.peek() == Some(&'[') {
                chars.next();
                for c2 in chars.by_ref() {
                    if c2.is_ascii_alphabetic() {
                        break;
                    }
                }
            }
            continue;
        }
        out.push(c);
    }
    out
}

/// Local branches, with the current one marked.
pub fn branches(path: &Path) -> GitResult<Vec<String>> {
    Ok(git(path, &["branch", "--format=%(HEAD)%(refname:short)"])?
        .lines()
        .map(str::to_string)
        .filter(|s| !s.is_empty())
        .collect())
}

/// Check out a branch.
pub fn checkout(path: &Path, branch: &str) -> GitResult<()> {
    git(path, &["checkout", branch]).map(|_| ())
}

/// A commit's changed paths, for the graph's detail pane.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitFile {
    pub path: String,
    /// `A` added, `M` modified, `D` deleted, `R` renamed.
    pub status: String,
}

/// The files one commit touched.
pub fn commit_files(path: &Path, sha: &str) -> GitResult<Vec<CommitFile>> {
    let raw = git(
        path,
        &["show", "--name-status", "--format=", "--no-renames", sha],
    )?;
    Ok(raw
        .lines()
        .filter(|l| !l.trim().is_empty())
        .filter_map(|line| {
            let mut parts = line.split('\t');
            let status = parts.next()?.to_string();
            let file = parts.next()?.to_string();
            Some(CommitFile { path: file, status })
        })
        .collect())
}

/// A commit's full diff as unified patch text (for the detail view).
pub fn commit_diff(path: &Path, sha: &str, file: &str) -> GitResult<String> {
    git_text(path, &["show", sha, "--", file])
}

/// One conflicted file and the hunks git left in it.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Conflict {
    pub path: String,
    /// Each `<<<<<<<` … `>>>>>>>` block, in file order.
    pub hunks: Vec<ConflictHunk>,
    /// The file with the markers, for the diff view.
    pub text: String,
}

/// One side-by-side choice inside a conflicted file.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConflictHunk {
    /// What `HEAD` (ours) has here.
    pub ours: String,
    /// What the other branch (theirs) has here.
    pub theirs: String,
    /// The branch or commit names git put on the markers.
    pub ours_label: String,
    pub theirs_label: String,
}

/// The paths git reports as unmerged, with their conflict blocks.
pub fn conflicts(path: &Path) -> GitResult<Vec<Conflict>> {
    let raw = git(path, &["diff", "--name-only", "--diff-filter=U"])?;
    let mut out = Vec::new();
    for file in raw.lines().filter(|l| !l.is_empty()) {
        let full = path.join(file);
        let text = std::fs::read_to_string(&full).unwrap_or_default();
        out.push(Conflict {
            path: file.to_string(),
            hunks: parse_conflict_markers(&text),
            text,
        });
    }
    Ok(out)
}

/// Split a file with conflict markers into its hunks.
/// The text after a run of at least seven `ch`, when the line starts with one.
///
/// `<<<<<<< HEAD` is the usual form; git writes `<<<<<<<< HEAD` once the content
/// already contains seven. The run length is not interesting, only that there is
/// a run.
fn marker(line: &str, ch: char) -> Option<&str> {
    let n = line.chars().take_while(|c| *c == ch).count();
    if n >= 7 {
        Some(line[n..].trim_start_matches(' '))
    } else {
        None
    }
}

/// The new path of a `git diff --numstat` rename expression.
///
/// `old => new` and `dir/{old => new}/rest` are the two forms; anything else is
/// returned unchanged.
fn rename_target(file: &str) -> String {
    let Some(i) = file.find(" => ") else { return file.to_string() };
    // `dir/{old => new}/rest`: join the text before the brace, the new name, and
    // the text after the closing brace.
    if let Some(open) = file[..i].rfind('{') {
        if let Some(close_rel) = file[i..].find('}') {
            let close = i + close_rel;
            let new_name = file[i + 4..close].trim_end_matches('/');
            let prefix = file[..open].trim_end_matches('/');
            let suffix = file[close + 1..].trim_start_matches('/');
            return [prefix, new_name, suffix].iter().filter(|p| !p.is_empty()).copied().collect::<Vec<_>>().join("/");
        }
    }
    file[i + 4..].trim().to_string()
}

/// Split one `git grep` hit into its path, line number and text.
fn split_grep_line(line: &str) -> Option<((String, u32), String)> {
    let mut found = None;
    let mut from = 0;
    while let Some(i) = line[from..].find(':') {
        let at = from + i;
        let after = &line[at + 1..];
        let digits = after.bytes().take_while(|b| b.is_ascii_digit()).count();
        if digits > 0 && after.as_bytes().get(digits) == Some(&b':') {
            if let Ok(n) = after[..digits].parse::<u32>() {
                found = Some((at, n, digits));
            }
        }
        from = at + 1;
    }
    let (at, n, digits) = found?;
    Some(((line[..at].to_string(), n), line[at + 1 + digits + 1..].to_string()))
}

fn parse_conflict_markers(text: &str) -> Vec<ConflictHunk> {
    let mut hunks = Vec::new();
    let mut ours: Option<(String, Vec<String>)> = None;
    let mut theirs: Option<Vec<String>> = None;
    // Inside the ancestor section of a diff3-style block.
    let mut base = false;
    for line in text.lines() {
        // Git widens a marker to 8+ characters when the conflicted content itself
        // has a line starting with seven of them, so the width is whatever run of
        // the character the line starts with — not exactly seven. Matching seven
        // lost the whole file's hunks in that case.
        if let Some(rest) = marker(line, '<') {
            ours = Some((rest.trim().to_string(), Vec::new()));
            theirs = None;
            base = false;
            continue;
        }
        // `||||||| base` starts the ancestor section in diff3 / zdiff3 style;
        // its lines are not ours and not theirs, so drop them.
        if ours.is_some() && theirs.is_none() && marker(line, '|').is_some() {
            base = true;
            continue;
        }
        if ours.is_some() && marker(line, '=').is_some() {
            theirs = Some(Vec::new());
            base = false;
            continue;
        }
        if let Some(rest) = marker(line, '>') {
            if let (Some((ours_label, ours_lines)), Some(theirs_lines)) = (ours.take(), theirs.take()) {
                hunks.push(ConflictHunk {
                    ours: ours_lines.join("\n"),
                    theirs: theirs_lines.join("\n"),
                    ours_label,
                    theirs_label: rest.trim().to_string(),
                });
            }
            continue;
        }
        if base {
            continue;
        }
        if let Some((_, lines)) = ours.as_mut() {
            match theirs.as_mut() {
                Some(t) => t.push(line.to_string()),
                None => lines.push(line.to_string()),
            }
        }
    }
    hunks
}

/// Resolve one conflicted file by picking a side for a hunk.
///
/// `choice` is `"ours"` or `"theirs"`: git's own `--ours` / `--theirs` checkout
/// is used for the whole file, which is exact and leaves no marker behind.
pub fn resolve(path: &Path, file: &str, choice: &str) -> GitResult<()> {
    let flag = match choice {
        "ours" => "--ours",
        "theirs" => "--theirs",
        other => return Err(GitError::Message(format!("unknown side {other}"))),
    };
    git(path, &["checkout", flag, "--", file]).map(|_| ())
}

/// Write the given text as the resolution and stage it (the "both" choice).
pub fn resolve_with(path: &Path, file: &str, text: &str) -> GitResult<()> {
    std::fs::write(path.join(file), text).map_err(|e| GitError::Message(e.to_string()))?;
    git(path, &["add", "--", file]).map(|_| ())
}

/// Whether a merge is in progress.
pub fn merging(path: &Path) -> bool {
    path.join(".git").join("MERGE_HEAD").exists()
}

/// Stage only some of a file's changed lines, the way `git add -p` does.
///
/// `keep` names the changed lines that go in, as the viewer labelled them:
/// `oldLine:newLine` with an empty side for a line that exists on only one.
/// Everything else stays in the working tree.
///
/// The patch is produced by git itself (`git diff` against the index, one hunk
/// per change with full context) and then rewritten: a line git marked `-` or
/// `+` that is not in `keep` is dropped from its side, and the surviving counts
/// go back into the hunk header. `git apply --cached` then puts exactly those
/// lines in the index. Reusing git's own patch means the file headers, modes
/// and paths are right by construction.
/// Stage a specific subset of a file's changed lines.
///
/// `excluded` selects the model. The reference client ticks *what goes in*, so a
/// file with no ticks stages nothing and the boxes start empty; a review client
/// that shows a change list usually starts from "all of this file is going in"
/// and lets you untick what is not. Both are the same patch with the wanted set
/// inverted, so the plumbing is shared and only the interpretation differs.
pub fn stage_lines_model(path: &Path, file: &str, keys: &[String], excluded: bool) -> GitResult<()> {
    if keys.is_empty() && !excluded {
        return Ok(());
    }
    // Full context, so one change per hunk and a dropped line cannot pull its
    // neighbours' counts out of step.
    let raw = git_text(
        path,
        &[
            // `--no-ext-diff` is not enough on its own: a `diff.external` or an
            // alias can still take `git diff` away from the plumbing, so the
            // patch is read with the options that force it.
            "-c", "diff.external=",
            "-c", "diff.noprefix=false",
            "diff", "--no-color", "--no-ext-diff", "--no-textconv", "-U100000", "--", file,
        ],
    )?;
    if raw.trim().is_empty() {
        return Ok(());
    }
    let given: std::collections::HashSet<&str> = keys.iter().map(String::as_str).collect();
    // In the exclusion model every changed line is wanted unless it is listed,
    // so the membership test is inverted at the two places that ask.
    let wanted = |k: &str| if excluded { !given.contains(k) } else { given.contains(k) };
    let mut out = String::new();
    let mut old_seen = 0usize;
    let mut new_seen = 0usize;
    let mut hunk_body: Vec<String> = Vec::new();
    let mut hunk_head: Option<String> = None;

    let flush = |out: &mut String, head: &Option<String>, body: &Vec<String>| {
        let Some(head) = head else { return };
        let old_n = body.iter().filter(|l| l.starts_with(' ') || l.starts_with('-')).count();
        let new_n = body.iter().filter(|l| l.starts_with(' ') || l.starts_with('+')).count();
        // `@@ -a,b +c,d @@` with the counts we actually kept.
        let mut parts = head.split(' ');
        let _ = parts.next();
        let old_range = parts.next().unwrap_or("-0,0").trim_start_matches('-');
        let new_range = parts.next().unwrap_or("+0,0").trim_start_matches('+');
        let old_start = old_range.split(',').next().unwrap_or("0");
        let new_start = new_range.split(',').next().unwrap_or("0");
        out.push_str(&format!("@@ -{old_start},{old_n} +{new_start},{new_n} @@\n"));
        for line in body {
            out.push_str(line);
            out.push('\n');
        }
    };

    for line in raw.split_inclusive('\n') {
        let text = line.trim_end_matches('\n');
        if text.starts_with("@@") {
            flush(&mut out, &hunk_head, &hunk_body);
            hunk_head = Some(text.to_string());
            hunk_body.clear();
            let mut f = text.split_whitespace();
            let _ = f.next();
            let old_start: usize = f
                .next()
                .unwrap_or("-0,0")
                .trim_start_matches('-')
                .split(',')
                .next()
                .and_then(|v| v.parse().ok())
                .unwrap_or(1);
            let new_start: usize = f
                .next()
                .unwrap_or("+0,0")
                .trim_start_matches('+')
                .split(',')
                .next()
                .and_then(|v| v.parse().ok())
                .unwrap_or(1);
            old_seen = old_start.saturating_sub(1);
            new_seen = new_start.saturating_sub(1);
            continue;
        }
        if hunk_head.is_none() {
            out.push_str(line);
            continue;
        }
        let (mark, body) = (text.chars().next(), text.get(1..).unwrap_or(""));

        // A change the caller did not keep becomes context on the old side: the
        // line is unchanged as far as this commit is concerned, so it stays in
        // the patch as a context line and keeps its neighbour's counts right.
        // The matching inserted line is simply left out. This is exactly what
        // `git add -p` writes when a hunk is split and only part is taken.
        if mark == Some('-') {
            old_seen += 1;
            let key = format!("{old_seen}:0");
            if wanted(&key) {
                hunk_body.push(text.to_string());
            } else {
                // Becomes context: shown with a leading space, counted on both sides.
                new_seen += 1;
                hunk_body.push(format!(" {body}"));
            }
        } else if mark == Some('+') {
            new_seen += 1;
            let key = format!("0:{new_seen}");
            // An insertion is kept only if asked for; otherwise the line does not
            // exist in this commit and is left out entirely.
            if wanted(&key) {
                hunk_body.push(text.to_string());
            }
        } else if mark == Some(' ') {
            old_seen += 1;
            new_seen += 1;
            hunk_body.push(text.to_string());
        } else if body.is_empty() && text.is_empty() {
            old_seen += 1;
            new_seen += 1;
            hunk_body.push(" ".to_string());
        }
    }
    flush(&mut out, &hunk_head, &hunk_body);

    // A patch with no `+` would stage nothing; skip the write in that case.
    if !out.lines().any(|l| l.starts_with('+') && !l.starts_with("+++")) {
        return Ok(());
    }
    let patch_path = std::env::temp_dir().join(format!(
        "diffs-work-partial-{}-{}.patch",
        std::process::id(),
        std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos())
            .unwrap_or(0)
    ));
    std::fs::write(&patch_path, out.as_bytes()).map_err(|e| GitError::Message(e.to_string()))?;
    let result = git(
        path,
        &["apply", "--cached", "--unidiff-zero", "--whitespace=nowarn", &patch_path.display().to_string()],
    );
    if result.is_err() && std::env::var("DIFFS_DEBUG_PATCH").is_ok() {
        eprintln!("--- patch that failed ---\n{out}\n--- end ---");
    }
    // Removed either way: the file holds the reader's own lines, and a failed
    // apply used to leave it behind in the temp directory.
    let _ = std::fs::remove_file(&patch_path);
    result.map(|_| ())
}

#[cfg(test)]
mod partial_tests {
    use super::*;
    use std::process::Command;

    fn sh(dir: &Path, args: &[&str]) {
        Command::new("git").current_dir(dir).args(args).output().expect("git");
    }

    #[test]
    fn staging_only_some_lines_leaves_the_rest_in_the_working_tree() {
        let dir = std::env::temp_dir().join(format!("diffs-partial-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        sh(&dir, &["init", "-q"]);
        sh(&dir, &["config", "user.email", "t@t.t"]);
        sh(&dir, &["config", "user.name", "T"]);
        std::fs::write(dir.join("f.txt"), "l1\nl2\nl3\nl4\nl5\n").unwrap();
        sh(&dir, &["add", "."]);
        sh(&dir, &["commit", "-qm", "init"]);
        std::fs::write(dir.join("f.txt"), "l1\nCHANGED2\nl3\nCHANGED4\nl5\n").unwrap();

        // Keep only the second line's change: the delete of `l2` and the insert
        // of `CHANGED2`.
        stage_lines_model(&dir, "f.txt", &["2:0".to_string(), "0:2".to_string()], false).unwrap();

        let cached = git(&dir, &["diff", "--cached", "--name-only"]).unwrap();
        assert_eq!(cached, "f.txt", "the file is staged");

        let staged_patch = git(&dir, &["diff", "--cached", "--no-ext-diff", "-U0"]).unwrap();
        assert!(staged_patch.contains("CHANGED2"), "the kept line is staged: {staged_patch}");
        assert!(!staged_patch.contains("CHANGED4"), "the other change is not staged: {staged_patch}");

        let working = std::fs::read_to_string(dir.join("f.txt")).unwrap();
        assert!(working.contains("CHANGED4"), "the working tree keeps everything: {working}");
    }
}

/// One row of the graph: a commit, and the lanes it takes.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GraphRow {
    pub sha: String,
    pub short: String,
    pub subject: String,
    pub author: String,
    pub date: String,
    /// Lane indices this row's lines enter from and leave to, for the drawing.
    pub lanes: Vec<usize>,
    /// The lane this commit sits on.
    pub lane: usize,
    /// Total lanes in play at this row.
    pub width: usize,
    /// Refs pointing here (`HEAD -> main`, `origin/main`, `v1.0`).
    pub refs: Vec<String>,
    /// The parents' short ids, so the front end can draw the edges.
    pub parents: Vec<String>,
}

/// The commit graph, newest first, with lane assignments.
///
/// Lanes are assigned the way every graph viewer does it: walking the commits
/// in topological order, a commit takes the lane its first child left behind,
/// its first parent continues that lane, and any further parents start or join
/// other lanes. Doing it here rather than in the front end means one pass over
/// the log and no second call for the edges.
pub fn graph(path: &Path, limit: usize) -> GitResult<Vec<GraphRow>> {
    let raw = git(
        path,
        &[
            "log",
            "--topo-order",
            &format!("--max-count={limit}"),
            "--date=short",
            "--decorate=short",
            "--format=%x1f%h%x1f%H%x1f%P%x1f%s%x1f%an%x1f%ad%x1f%D",
        ],
    )?;

    // (sha, parents, subject, author, date, refs)
    let mut commits: Vec<(String, String, Vec<String>, String, String, String, String)> = Vec::new();
    for line in raw.lines() {
        // 8 fields: short, full, parents, subject, author, date, refs — plus the
        // empty first element the leading separator produces. `%D` is empty for
        // a commit with no refs, and `split` keeps that empty field.
        let f: Vec<&str> = line.split('\u{1f}').collect();
        if f.len() < 7 {
            continue;
        }
        let refs = f.get(7).copied().unwrap_or("");
        commits.push((
            f[1].to_string(),
            f[2].to_string(),
            f[3].split_whitespace().map(str::to_string).collect(),
            f[4].to_string(),
            f[5].to_string(),
            f[6].to_string(),
            refs.to_string(),
        ));
    }

    // lane -> the commit that lane is waiting for (its next row).
    let mut lanes: Vec<Option<String>> = Vec::new();
    let mut out = Vec::new();
    let mut peak = 1usize;

    for (short, sha, parents, subject, author, date, decorate) in commits {
        // The commit sits on the first lane waiting for it, or a fresh lane.
        let lane = match lanes.iter().position(|l| l.as_deref() == Some(sha.as_str())) {
            Some(i) => i,
            None => {
                match lanes.iter().position(|l| l.is_none()) {
                    Some(i) => i,
                    None => {
                        lanes.push(None);
                        lanes.len() - 1
                    }
                }
            }
        };

        // Lanes alive at this row: everything up to the last active one.
        let active: Vec<usize> = lanes
            .iter()
            .enumerate()
            .filter(|(_, l)| l.is_some())
            .map(|(i, _)| i)
            .collect();
        let mut row_lanes = active.clone();
        row_lanes.push(lane);
        row_lanes.sort_unstable();
        row_lanes.dedup();

        // This lane now waits for the first parent; the others clear or open.
        lanes[lane] = parents.first().cloned();
        for p in parents.iter().skip(1) {
            if let Some(existing) = lanes.iter().position(|l| l.as_deref() == Some(p.as_str())) {
                let _ = existing;
                continue;
            }
            if let Some(free) = lanes.iter().position(|l| l.is_none()) {
                lanes[free] = Some(p.clone());
            } else {
                lanes.push(Some(p.clone()));
            }
        }
        // Drop lanes that point at commits already drawn (a merged branch that ends here).
        for l in lanes.iter_mut() {
            if l.as_deref() == Some(sha.as_str()) && !parents.contains(&sha) {
                *l = None;
            }
        }

        peak = peak.max(lanes.len());
        let refs: Vec<String> = decorate
            .split(", ")
            .filter(|s| !s.trim().is_empty())
            .map(|s| s.replace("HEAD -> ", "HEAD → ").replace("tag: ", ""))
            .collect();

        out.push(GraphRow {
            sha,
            short,
            subject,
            author,
            date,
            lane,
            width: peak,
            refs,
            parents: parents.iter().map(|p| p.chars().take(7).collect()).collect(),
            lanes: row_lanes,
        });
    }
    Ok(out)
}

#[cfg(test)]
mod graph_tests {
    use super::*;
    use std::process::Command;

    #[test]
    fn assigns_lanes_across_a_merge() {
        let dir = std::env::temp_dir().join(format!("diffs-graph-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        let sh = |args: &[&str]| {
            Command::new("git").current_dir(&dir).args(args).output().expect("git");
        };
        sh(&["init", "-q"]);
        sh(&["config", "user.email", "t@t.t"]);
        sh(&["config", "user.name", "T"]);
        std::fs::write(dir.join("a.txt"), "1\n").unwrap();
        sh(&["add", "."]);
        sh(&["commit", "-qm", "base"]);
        sh(&["checkout", "-qb", "side"]);
        std::fs::write(dir.join("b.txt"), "2\n").unwrap();
        sh(&["add", "."]);
        sh(&["commit", "-qm", "side work"]);
        // Back to the branch the first commit was made on, whatever it is named.
        sh(&["checkout", "-q", "@{-1}"]);
        std::fs::write(dir.join("c.txt"), "3\n").unwrap();
        sh(&["add", "."]);
        sh(&["commit", "-qm", "main work"]);
        sh(&["merge", "-q", "--no-ff", "side", "-m", "merge side"]);

        let rows = graph(&dir, 50).expect("graph");
        assert!(rows.len() >= 4, "every commit has a row, got {}", rows.len());
        assert!(
            rows.iter().any(|r| r.parents.len() > 1),
            "the merge carries two parents"
        );
        assert!(rows.iter().any(|r| r.width > 1), "a branch makes more than one lane");
    }
}

/// One entry of the repository's file tree.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TreeEntry {
    /// Path relative to the repository root.
    pub path: String,
    /// `file` or `dir`.
    pub kind: String,
    /// True for a path git ignores (`.env`, `node_modules`, …).
    pub ignored: bool,
    /// True when the working tree has an uncommitted change here.
    pub changed: bool,
}

/// The tracked and untracked files of a repository, for the file tree.
///
/// `ls-files` is asked for both tracked and untracked-but-not-ignored paths in
/// one call, and git-ignored ones separately, so the tree can show a `.env`
/// dimmed rather than making it look like a tracked file.
pub fn tree(path: &Path) -> GitResult<Vec<TreeEntry>> {
    let mut out: Vec<TreeEntry> = Vec::new();
    let mut seen: std::collections::HashSet<String> = std::collections::HashSet::new();

    let tracked = git(path, &["ls-files", "-z", "--cached", "--others", "--exclude-standard"])?;
    for file in tracked.split('\0').filter(|s| !s.is_empty()) {
        if seen.insert(file.to_string()) {
            out.push(TreeEntry {
                path: file.to_string(),
                kind: "file".into(),
                ignored: false,
                changed: false,
            });
        }
    }

    // Ignored files are listed only at the top level and in the directories the
    // user is likely to care about; `--others --ignored` on a big tree returns
    // every file under `node_modules`, which is neither useful nor fast.
    if let Ok(ignored) = git(path, &["ls-files", "-z", "--others", "--ignored", "--exclude-standard", "--directory"]) {
        for file in ignored.split('\0').filter(|s| !s.is_empty()) {
            let name = file.trim_end_matches('/');
            if seen.insert(name.to_string()) {
                out.push(TreeEntry {
                    path: name.to_string(),
                    kind: if file.ends_with('/') { "dir".into() } else { "file".into() },
                    ignored: true,
                    changed: false,
                });
            }
        }
    }

    let changed: std::collections::HashSet<String> = changes(path)?.into_iter().map(|c| c.path).collect();
    for entry in out.iter_mut() {
        entry.changed = changed.contains(&entry.path);
    }
    out.sort_by(|a, b| a.path.cmp(&b.path));
    Ok(out)
}

/// One hit from a text search.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SearchHit {
    pub path: String,
    pub line: u32,
    /// The line's text, trimmed of leading indentation.
    pub text: String,
}

/// Search the working tree with `git grep`, so the ignore rules and the
/// repository's own notion of what it contains are respected.
pub fn search(path: &Path, query: &str, limit: usize) -> GitResult<Vec<SearchHit>> {
    if query.trim().is_empty() {
        return Ok(Vec::new());
    }
    let raw = git(
        path,
        &[
            "-c", "diff.external=",
            "grep", "--no-color", "-n", "-I", "--untracked", "-e", query,
        ],
    )?;
    let mut hits = Vec::new();
    for line in raw.lines() {
        // `path:line:text`. The path may contain colons, so the *number* is what
        // locates the boundary: the first `:<digits>:` that is followed by the
        // text. Splitting three ways from the left gave a path of `sub` for
        // `sub/a:1:x.txt`, and then opened a file that does not exist.
        let Some((path_part, rest)) = split_grep_line(line) else {
            continue;
        };
        hits.push(SearchHit {
            path: path_part.0,
            line: path_part.1,
            text: rest.trim_end().to_string(),
        });
        if hits.len() >= limit {
            break;
        }
    }
    Ok(hits)
}

/// One blamed line: who last touched it, and in which commit.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct BlameLine {
    /// 1-based line number in the file's current state.
    pub line: u32,
    /// Short commit id.
    pub sha: String,
    pub author: String,
    /// `YYYY-MM-DD`.
    pub date: String,
    /// The commit's subject, for the hover card.
    pub summary: String,
}

/// `git blame` for one file, one entry per line.
///
/// Read with `--line-porcelain` so every line carries its own commit fields
/// instead of only the first of a run; the parse keeps just the five fields the
/// column draws.
pub fn blame(path: &Path, file: &str) -> GitResult<Vec<BlameLine>> {
    let raw = git(path, &["blame", "--line-porcelain", "--", file])?;
    let mut out = Vec::new();
    let mut cur: Option<BlameLine> = None;
    for line in raw.lines() {
        // The header of each entry: `<sha> <orig-line> <final-line> [<group>]`.
        if line.len() >= 40 && line.as_bytes()[..40].iter().all(|b| b.is_ascii_hexdigit()) {
            if let Some(entry) = cur.take() {
                out.push(entry);
            }
            let mut parts = line.split(' ');
            let sha = parts.next().unwrap_or("").chars().take(7).collect::<String>();
            let final_line = parts.nth(1).and_then(|v| v.parse().ok()).unwrap_or(0);
            cur = Some(BlameLine {
                line: final_line,
                sha,
                author: String::new(),
                date: String::new(),
                summary: String::new(),
            });
            continue;
        }
        if let Some(entry) = cur.as_mut() {
            if let Some(rest) = line.strip_prefix("author ") {
                entry.author = rest.to_string();
            } else if let Some(rest) = line.strip_prefix("author-time ") {
                // Seconds since the epoch; the column wants a date.
                if let Ok(secs) = rest.trim().parse::<i64>() {
                    entry.date = format_date(secs);
                }
            } else if let Some(rest) = line.strip_prefix("summary ") {
                entry.summary = rest.to_string();
            }
        }
    }
    if let Some(entry) = cur.take() {
        out.push(entry);
    }
    Ok(out)
}

/// `YYYY-MM-DD` from a Unix timestamp, without pulling in a date library.
fn format_date(unix: i64) -> String {
    // Days since the epoch, then civil-from-days (Howard Hinnant's algorithm).
    let days = unix.div_euclid(86_400);
    let z = days + 719_468;
    let era = if z >= 0 { z } else { z - 146_096 } / 146_097;
    let doe = z - era * 146_097;
    let yoe = (doe - doe / 1460 + doe / 36_524 - doe / 146_096) / 365;
    let y = yoe + era * 400;
    let doy = doe - (365 * yoe + yoe / 4 - yoe / 100);
    let mp = (5 * doy + 2) / 153;
    let d = doy - (153 * mp + 2) / 5 + 1;
    let m = if mp < 10 { mp + 3 } else { mp - 9 };
    let y = if m <= 2 { y + 1 } else { y };
    format!("{y:04}-{m:02}-{d:02}")
}

/// Remote operations, kept separate so the side effects are easy to see.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GitOutcome {
    /// What git printed, trimmed.
    pub output: String,
    /// False when git refused or the network failed.
    pub ok: bool,
}

/// Fetch every remote's refs (read-only: no working tree change).
pub fn fetch(path: &Path) -> GitResult<GitOutcome> {
    Ok(run_reported(path, &["fetch", "--all", "--prune"]))
}

/// Pull the current branch's upstream, fast-forward only.
///
/// `--ff-only` on purpose: a merge conflict from a pull is the one thing a
/// review client should not surprise someone with. A non-fast-forward pull
/// reports what to do instead.
pub fn pull(path: &Path) -> GitResult<GitOutcome> {
    Ok(run_reported(path, &["pull", "--ff-only"]))
}

/// Push the current branch to its upstream.
pub fn push(path: &Path) -> GitResult<GitOutcome> {
    Ok(run_reported(path, &["push"]))
}

/// Amend the last commit with what is staged, keeping its message.
pub fn amend(path: &Path) -> GitResult<GitOutcome> {
    Ok(run_reported(path, &["commit", "--amend", "--no-edit", "--no-verify"]))
}

/// Stash the working tree, including untracked files.
pub fn stash(path: &Path, message: &str) -> GitResult<GitOutcome> {
    let msg = if message.trim().is_empty() { "diffs.work" } else { message.trim() };
    Ok(run_reported(path, &["stash", "push", "-u", "-m", msg]))
}

/// One stash entry.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct StashEntry {
    /// `stash@{0}`.
    pub reference: String,
    pub message: String,
}

/// The stash list, newest first.
pub fn stashes(path: &Path) -> GitResult<Vec<StashEntry>> {
    let raw = git(path, &["stash", "list", "--format=%gd%x1f%gs"]).unwrap_or_default();
    Ok(raw
        .lines()
        .filter_map(|line| {
            let mut it = line.split('\u{1f}');
            let reference = it.next()?.to_string();
            let message = it.next().unwrap_or("").to_string();
            Some(StashEntry { reference, message })
        })
        .collect())
}

/// Apply and drop one stash entry, or only apply it with `keep`.
pub fn stash_apply(path: &Path, reference: &str, keep: bool) -> GitResult<GitOutcome> {
    if keep {
        Ok(run_reported(path, &["stash", "apply", reference]))
    } else {
        Ok(run_reported(path, &["stash", "pop", reference]))
    }
}

/// Drop one stash entry.
pub fn stash_drop(path: &Path, reference: &str) -> GitResult<GitOutcome> {
    Ok(run_reported(path, &["stash", "drop", reference]))
}

/// Continue a merge after the conflicts are resolved.
pub fn merge_continue(path: &Path) -> GitResult<GitOutcome> {
    Ok(run_reported(path, &["commit", "--no-edit", "--no-verify"]))
}

/// Abandon the merge in progress.
pub fn merge_abort(path: &Path) -> GitResult<GitOutcome> {
    Ok(run_reported(path, &["merge", "--abort"]))
}

/// Run git and report its output instead of failing on a non-zero status.
///
/// Fetch, pull, push and the merge helpers are the commands whose failure is
/// information (no upstream, network down, conflicts) rather than a bug in the
/// client, so the caller shows what git said.
fn run_reported(dir: &Path, args: &[&str]) -> GitOutcome {
    match Command::new("git")
        .current_dir(dir)
        .args(args)
        .env("GIT_OPTIONAL_LOCKS", "0")
        .env("GIT_TERMINAL_PROMPT", "0")
        .env("LC_ALL", "C")
        .output()
    {
        Ok(out) => {
            let mut text = String::from_utf8_lossy(&out.stdout).trim().to_string();
            let err = String::from_utf8_lossy(&out.stderr).trim().to_string();
            if !err.is_empty() {
                if !text.is_empty() {
                    text.push('\n');
                }
                text.push_str(&err);
            }
            GitOutcome { output: text, ok: out.status.success() }
        }
        Err(e) => GitOutcome { output: format!("could not run git: {e}"), ok: false },
    }
}

/// Reveal a path in the platform file manager.
pub fn reveal(path: &Path, file: &str) -> GitResult<()> {
    let target = path.join(file);
    // `-R` selects the file in Finder rather than opening it.
    let status = Command::new("open").arg("-R").arg(&target).status();
    match status {
        Ok(s) if s.success() => Ok(()),
        Ok(s) => Err(GitError::Message(format!("open -R exited {}", s.code().unwrap_or(-1)))),
        Err(e) => Err(GitError::Message(e.to_string())),
    }
}

/// Delete a branch. `force` allows removing one with unmerged commits.
pub fn delete_branch(path: &Path, name: &str, force: bool) -> GitResult<GitOutcome> {
    let flag = if force { "-D" } else { "-d" };
    Ok(run_reported(path, &["branch", flag, name]))
}

/// Rename a branch.
pub fn rename_branch(path: &Path, from: &str, to: &str) -> GitResult<GitOutcome> {
    Ok(run_reported(path, &["branch", "-m", from, to]))
}

/// Create a branch and switch to it.
pub fn create_branch(path: &Path, name: &str) -> GitResult<GitOutcome> {
    Ok(run_reported(path, &["checkout", "-b", name]))
}

/// Merge a branch into the current one.
pub fn merge_branch(path: &Path, name: &str) -> GitResult<GitOutcome> {
    Ok(run_reported(path, &["merge", "--no-edit", name]))
}

/// The configured remotes, for a menu that says where a push would go.
pub fn remotes(path: &Path) -> GitResult<Vec<String>> {
    let raw = git(path, &["remote", "-v"]).unwrap_or_default();
    let mut out: Vec<String> = Vec::new();
    for line in raw.lines() {
        if let Some(name) = line.split_whitespace().next() {
            if !out.iter().any(|n| n == name) {
                out.push(name.to_string());
            }
        }
    }
    Ok(out)
}

/// One repository's result from a group commit.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct GroupCommitResult {
    pub path: String,
    /// The new commit's short id, or empty when nothing was staged.
    pub commit: String,
    /// What git said, so a partial failure is visible per repository.
    pub output: String,
    pub ok: bool,
}

/// Commit the staged changes of several repositories with one message.
///
/// A review of a change that spans a service and its client is one commit
/// conceptually, written once; running the same message through each
/// repository is what makes that possible without retyping it.
pub fn commit_group(paths: &[String], message: &str) -> Vec<GroupCommitResult> {
    paths
        .iter()
        .map(|p| {
            let dir = Path::new(p);
            let staged = git_text(dir, &["diff", "--cached", "--name-only"]).unwrap_or_default();
            if staged.trim().is_empty() {
                return GroupCommitResult {
                    path: p.clone(),
                    commit: String::new(),
                    output: "没有已暂存的改动".into(),
                    ok: false,
                };
            }
            let out = run_reported(dir, &["commit", "-m", message, "--no-verify"]);
            let short = git_text(dir, &["rev-parse", "--short", "HEAD"]).unwrap_or_default();
            GroupCommitResult {
                path: p.clone(),
                commit: if out.ok { short.trim().to_string() } else { String::new() },
                output: out.output,
                ok: out.ok,
            }
        })
        .collect()
}

/// One commit that touched a given file.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FileCommit {
    pub sha: String,
    pub short: String,
    pub subject: String,
    pub author: String,
    pub date: String,
}

/// The commits that touched one file, newest first.
///
/// `--follow` is what makes a renamed file's history continuous, which is the
/// case that matters when you are reading why a line exists.
pub fn file_history(path: &Path, file: &str, limit: usize) -> GitResult<Vec<FileCommit>> {
    let raw = git(
        path,
        &[
            "log",
            "--follow",
            "--no-color",
            &format!("-n{limit}"),
            "--date=short",
            "--format=%H%x1f%h%x1f%s%x1f%an%x1f%ad",
            "--",
            file,
        ],
    )?;
    Ok(raw
        .lines()
        .filter_map(|line| {
            let mut f = line.split('\u{1f}');
            let sha = f.next()?.to_string();
            let short = f.next()?.to_string();
            Some(FileCommit {
                sha,
                short,
                subject: f.next().unwrap_or("").to_string(),
                author: f.next().unwrap_or("").to_string(),
                date: f.next().unwrap_or("").to_string(),
            })
        })
        .collect())
}

/// The two sides of one file at one commit's parent, versus the commit itself.
///
/// This is what "show this file at that commit" needs: the diff of that commit
/// for this path, not the working tree.
/// True when the commit has no parent.
fn is_root_commit(path: &Path, sha: &str) -> bool {
    git_text(path, &["rev-list", "--parents", "-n", "1", sha])
        .map(|t| t.split_whitespace().count() == 1)
        .unwrap_or(false)
}

pub fn commit_file_diff(path: &Path, sha: &str, file: &str) -> GitResult<FileDiff> {
    // A root commit has no parent, so its old side is empty — that is the answer,
    // not a failure. Any other error means the object is missing, and reporting
    // an empty side would draw the file as unchanged.
    let old_text = match git_text(path, &["show", &format!("{sha}^:{file}")]) {
        Ok(t) => t,
        Err(_) if is_root_commit(path, sha) => String::new(),
        Err(e) => return Err(e),
    };
    let new_text = git_text(path, &["show", &format!("{sha}:{file}")])?;
    let binary = old_text.contains('\0') || new_text.contains('\0');
    Ok(FileDiff {
        path: file.to_string(),
        old_text,
        new_text,
        binary,
    })
}

/// Both sides of one file between the working tree and another ref.
///
/// "Compare with branch" is the question a review opens with — what does this
/// branch change relative to that one — and it is a `git diff <ref>` for the
/// current path.
pub fn compare_with(path: &Path, file: &str, rev: &str) -> GitResult<FileDiff> {
    let old_text = git_text(path, &["show", &format!("{rev}:{file}")]).unwrap_or_default();
    let working = path.join(file);
    let new_text = if working.exists() {
        std::fs::read(&working)
            .map(|b| String::from_utf8_lossy(&b).into_owned())
            .unwrap_or_default()
    } else {
        String::new()
    };
    let binary = old_text.contains('\0') || new_text.contains('\0');
    Ok(FileDiff {
        path: file.to_string(),
        old_text,
        new_text,
        binary,
    })
}

/// Write a file's new text, or return why it could not be written.
///
/// Edits are deliberately narrow: the path must be inside the repository and
/// must already exist, so a typo cannot create a file outside the tree.
pub fn write_file(root: &Path, file: &str, text: &str) -> GitResult<()> {
    let root = root.canonicalize().map_err(|e| GitError::Message(e.to_string()))?;
    let target = root.join(file);
    let parent = target.parent().ok_or_else(|| GitError::Message("bad path".into()))?;
    let parent = parent.canonicalize().map_err(|e| GitError::Message(e.to_string()))?;
    if !parent.starts_with(&root) {
        return Err(GitError::Message("路径不在仓库内".into()));
    }
    // The file itself must resolve inside the repository too: a symlink such as
    // `notes.md -> ../secrets.txt` has a parent inside the tree and writing to the
    // link writes outside it. Checking only the parent was the gap.
    let resolved = target.canonicalize().map_err(|e| GitError::Message(e.to_string()))?;
    if !resolved.starts_with(&root) {
        return Err(GitError::Message("路径不在仓库内".into()));
    }
    std::fs::write(&resolved, text).map_err(|e| GitError::Message(e.to_string()))
}

/// A snapshot taken before a destructive change, so it can be undone.
///
/// Discarding a file's changes is a one-line command with no undo of its own,
/// so the client keeps the bytes it is about to throw away. Twenty of these cost
/// less than the one that matters.
#[derive(Debug, Clone)]
pub struct Snapshot {
    /// Repository-relative path.
    pub file: String,
    /// The working-tree content before the change, or `None` when the file did
    /// not exist (so undoing means deleting it again).
    pub content: Option<Vec<u8>>,
}

/// Capture what a discard is about to remove.
pub fn snapshot(root: &Path, files: &[String]) -> Vec<Snapshot> {
    files
        .iter()
        .map(|f| {
            let path = root.join(f);
            Snapshot {
                file: f.clone(),
                content: if path.exists() { std::fs::read(&path).ok() } else { None },
            }
        })
        .collect()
}

/// Put a snapshot back on disk.
pub fn restore(root: &Path, snapshot: &[Snapshot]) -> GitResult<()> {
    for s in snapshot {
        let path = root.join(&s.file);
        match &s.content {
            Some(bytes) => {
                if let Some(parent) = path.parent() {
                    let _ = std::fs::create_dir_all(parent);
                }
                std::fs::write(&path, bytes).map_err(|e| GitError::Message(e.to_string()))?;
            }
            // It did not exist before, so undoing means removing it again.
            None => {
                let _ = std::fs::remove_file(&path);
            }
        }
    }
    Ok(())
}

/// The branches a Git Flow workflow works from.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct FlowState {
    /// The mainline branch (`main` or `master`), when it exists.
    pub main: Option<String>,
    /// The integration branch (`develop`), when it exists.
    pub develop: Option<String>,
    /// Feature, release and hotfix branches, by prefix.
    pub features: Vec<String>,
    pub releases: Vec<String>,
    pub hotfixes: Vec<String>,
}

/// Which branch is checked out.
fn current_branch(root: &Path) -> String {
    git_text(root, &["rev-parse", "--abbrev-ref", "HEAD"])
        .unwrap_or_default()
        .trim()
        .to_string()
}

/// Read the flow branches. Nothing is created: this reports what is there, so
/// the menu can offer "start" or "finish" per the repository's own state.
pub fn flow_state(root: &Path) -> GitResult<FlowState> {
    let all = git_text(root, &["branch", "--format=%(refname:short)"]).unwrap_or_default();
    let names: Vec<String> = all.lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect();
    let has = |n: &str| names.iter().any(|x| x == n);
    let main = if has("main") { Some("main".into()) } else if has("master") { Some("master".into()) } else { None };
    let by = |prefix: &str| {
        let mut v: Vec<String> = names
            .iter()
            .filter(|n| n.starts_with(prefix))
            .cloned()
            .collect();
        v.sort();
        v
    };
    Ok(FlowState {
        main,
        develop: if has("develop") { Some("develop".into()) } else { None },
        features: by("feature/"),
        releases: by("release/"),
        hotfixes: by("hotfix/"),
    })
}

/// Create `develop` from the mainline, the step that makes the rest possible.
pub fn flow_init(root: &Path) -> GitResult<GitOutcome> {
    let main = flow_state(root)?
        .main
        .ok_or_else(|| GitError::Message("没有 main 或 master 分支".into()))?;
    let mut out = run_reported(root, &["checkout", "-b", "develop", &main]);
    if out.ok {
        let back = run_reported(root, &["checkout", &main]);
        out.output = format!("{}\n{}", out.output, back.output);
    }
    Ok(out)
}

/// Start a feature from `develop`, or a release/hotfix from the mainline.
pub fn flow_start(root: &Path, kind: &str, name: &str) -> GitResult<GitOutcome> {
    let state = flow_state(root)?;
    let branch = format!("{kind}/{name}");
    let base = match kind {
        "feature" => state.develop.clone().or(state.main.clone()),
        _ => state.main.clone(),
    }
    .ok_or_else(|| GitError::Message("没有可用的基础分支".into()))?;
    Ok(run_reported(root, &["checkout", "-b", &branch, &base]))
}

/// Finish a flow branch: merge it where it belongs, optionally tag and delete.
///
/// A feature goes into `develop`. A release goes into the mainline *and*
/// `develop`, is tagged with its name, and deletes itself; a hotfix does the
/// same from the mainline. The caller's message names every step that happened,
/// because a five-step operation that reports only "done" is not a report.
pub fn flow_finish(root: &Path, kind: &str, name: &str) -> GitResult<GitOutcome> {
    let state = flow_state(root)?;
    let branch = format!("{kind}/{name}");
    let main = state
        .main
        .clone()
        .ok_or_else(|| GitError::Message("没有 main 或 master 分支".into()))?;
    let mut steps: Vec<String> = Vec::new();

    let targets: Vec<String> = match kind {
        "feature" => vec![state.develop.clone().unwrap_or(main)],
        "release" => vec![main.clone(), state.develop.clone().unwrap_or_else(|| main.clone())],
        "hotfix" => vec![main.clone(), state.develop.clone().unwrap_or_else(|| main.clone())],
        _ => return Err(GitError::Message(format!("未知的分支类型：{kind}"))),
    };
    let targets: Vec<String> = {
        let mut seen = std::collections::HashSet::new();
        targets.into_iter().filter(|t| seen.insert(t.clone())).collect()
    };

    for target in &targets {
        let co = run_reported(root, &["checkout", target]);
        if !co.ok {
            return Ok(GitOutcome { output: format!("切到 {target} 失败：{}", co.output), ok: false });
        }
        let merged = run_reported(root, &["merge", "--no-ff", "--no-edit", &branch]);
        if !merged.ok {
            // Leave the merge in progress: the reader resolves it in the client,
            // which is the whole reason to do this from a review tool.
            return Ok(GitOutcome {
                output: format!("合并到 {target} 时有冲突，请先解决：\n{}", merged.output),
                ok: false,
            });
        }
        steps.push(format!("合并到 {target}"));
    }

    if kind != "feature" {
        let message = format!("{branch}");
        let tag = run_reported(root, &["tag", "-a", name, "-m", &message]);
        if tag.ok {
            steps.push(format!("打标签 {name}"));
        }
    }

    let del = run_reported(root, &["branch", "-d", &branch]);
    if del.ok {
        steps.push(format!("删除 {branch}"));
    }

    let ends_on = current_branch(root);
    if !ends_on.is_empty() {
        steps.push(format!("当前在 {ends_on}"));
    }
    Ok(GitOutcome { output: steps.join(" · "), ok: true })
}

#[cfg(test)]
mod flow_tests {
    use super::*;
    use std::process::Command;

    fn sh(dir: &std::path::Path, args: &[&str]) {
        Command::new("git").current_dir(dir).args(args).output().expect("git");
    }

    #[test]
    fn a_feature_round_trips_through_develop() {
        let dir = std::env::temp_dir().join(format!("diffs-flow-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        sh(&dir, &["init", "-q"]);
        sh(&dir, &["config", "user.email", "t@t.t"]);
        sh(&dir, &["config", "user.name", "T"]);
        std::fs::write(dir.join("a.txt"), "a\n").unwrap();
        sh(&dir, &["add", "."]);
        sh(&dir, &["commit", "-qm", "init"]);
        sh(&dir, &["branch", "-M", "main"]);

        flow_init(&dir).expect("init");
        let state = flow_state(&dir).expect("state");
        assert_eq!(state.main.as_deref(), Some("main"));
        assert_eq!(state.develop.as_deref(), Some("develop"), "develop exists after init");

        flow_start(&dir, "feature", "login").expect("start");
        assert_eq!(current_branch(&dir), "feature/login");
        std::fs::write(dir.join("b.txt"), "b\n").unwrap();
        sh(&dir, &["add", "."]);
        sh(&dir, &["commit", "-qm", "work"]);

        let out = flow_finish(&dir, "feature", "login").expect("finish");
        assert!(out.ok, "finish reported: {}", out.output);
        assert!(out.output.contains("合并到 develop"), "summary names the merge: {}", out.output);
        assert_eq!(current_branch(&dir), "develop", "ends on develop");
        // The branch is gone and its commit is on develop.
        let branches = git_text(&dir, &["branch", "--format=%(refname:short)"]).unwrap();
        assert!(!branches.contains("feature/login"), "feature branch deleted");
        let log = git_text(&dir, &["log", "--oneline", "develop"]).unwrap();
        assert!(log.contains("work"), "the feature's commit reached develop");
    }
}

/// One `git worktree` of a repository.
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Worktree {
    /// Absolute path of the worktree's root.
    pub path: String,
    /// The branch it holds, or a detached marker.
    pub branch: String,
    /// True for the main worktree.
    pub main: bool,
}

/// The worktrees of a repository.
///
/// A branch checked out in another worktree cannot be checked out here, so a
/// review client that offers "switch to this branch" has to know which branches
/// are taken — the alternative is offering an action that always fails.
pub fn worktrees(root: &Path) -> GitResult<Vec<Worktree>> {
    let raw = git(root, &["worktree", "list", "--porcelain"]).unwrap_or_default();
    let mut out: Vec<Worktree> = Vec::new();
    let mut cur: Option<Worktree> = None;
    for line in raw.lines() {
        if let Some(p) = line.strip_prefix("worktree ") {
            if let Some(w) = cur.take() {
                out.push(w);
            }
            cur = Some(Worktree {
                path: p.to_string(),
                branch: String::new(),
                main: out.is_empty(),
            });
        } else if let Some(b) = line.strip_prefix("branch ") {
            if let Some(w) = cur.as_mut() {
                w.branch = b.trim_start_matches("refs/heads/").to_string();
            }
        } else if line == "detached" {
            if let Some(w) = cur.as_mut() {
                w.branch = "(detached)".into();
            }
        }
    }
    if let Some(w) = cur.take() {
        out.push(w);
    }
    Ok(out)
}

/// Create a branch at a commit and switch to it.
pub fn branch_at(root: &Path, name: &str, at: &str) -> GitResult<GitOutcome> {
    Ok(run_reported(root, &["checkout", "-b", name, at]))
}

/// Annotate a commit with a tag.
pub fn tag_at(root: &Path, name: &str, at: &str) -> GitResult<GitOutcome> {
    let message = format!("{name}");
    Ok(run_reported(root, &["tag", "-a", name, "-m", &message, at]))
}

/// Check out a commit, leaving the branch it was found on.
pub fn checkout_rev(root: &Path, rev: &str) -> GitResult<GitOutcome> {
    Ok(run_reported(root, &["checkout", rev]))
}

/// One commit's own diff, as two texts.
///
/// `git show <rev>` against its first parent; a root commit is diffed against
/// the empty tree so it reads as "everything was added" rather than failing.
pub fn commit_patch(root: &Path, rev: &str) -> GitResult<FileDiff> {
    // A bad rev or a broken object used to come back as an empty patch, which
    // the caller then labelled "the changes of commit X".
    let patch = git_text(
        root,
        &["-c", "diff.external=", "show", "--no-color", "--no-ext-diff", "--format=", rev],
    )?;
    Ok(FileDiff {
        path: rev.to_string(),
        old_text: String::new(),
        new_text: patch,
        binary: false,
    })
}

/// A diff of the working tree against any revision.
pub fn diff_against(root: &Path, rev: &str) -> GitResult<FileDiff> {
    let patch = git_text(
        root,
        &["-c", "diff.external=", "diff", "--no-color", "--no-ext-diff", rev],
    )
    .unwrap_or_default();
    Ok(FileDiff {
        path: rev.to_string(),
        old_text: String::new(),
        new_text: patch,
        binary: false,
    })
}

/// The commits that are on this branch but not on its upstream.
///
/// The reference client marks these in its history, which is the difference
/// between "I have written this" and "the others have it".
pub fn unpushed(root: &Path) -> GitResult<Vec<String>> {
    match git_text(root, &["rev-list", "@{upstream}..HEAD"]) {
        Ok(text) => Ok(text.lines().map(|l| l.trim().to_string()).filter(|l| !l.is_empty()).collect()),
        // No upstream configured: nothing is known to be pushed, so say nothing.
        Err(_) => Ok(Vec::new()),
    }
}

#[cfg(test)]
mod count_rules_tests {
    use super::*;

    fn scratch(name: &str) -> std::path::PathBuf {
        let uniq = format!("diffs-count-{name}-{}-{}", std::process::id(), std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos());
        let root = std::env::temp_dir().join(uniq);
        std::fs::create_dir_all(&root).unwrap();
        root
    }

    #[test]
    fn an_untracked_file_reports_its_lines() {
        // It is not in `diff HEAD`, so it used to read +0 −0: a new file that
        // adds three lines looked like an empty change.
        let root = scratch("new");
        git(&root, &["init", "-q"]).unwrap();
        git(&root, &["config", "user.email", "t@t.t"]).unwrap();
        git(&root, &["config", "user.name", "T"]).unwrap();
        std::fs::write(root.join("keep.txt"), "x\n").unwrap();
        git(&root, &["add", "."]).unwrap();
        git(&root, &["commit", "-qm", "i"]).unwrap();
        std::fs::write(root.join("new.txt"), "a\nb\nc\n").unwrap();

        let list = changes(&root).unwrap();
        let entry = list.iter().find(|c| c.path == "new.txt").expect("the new file is listed");
        assert!(entry.untracked);
        assert_eq!((entry.additions, entry.deletions), (3, 0));
    }

    #[test]
    fn a_binary_counts_zero_not_one() {
        // The site reports +0 −0 for a binary; saying +1 −1 here made the two
        // windows disagree about the same file.
        let root = scratch("bin");
        git(&root, &["init", "-q"]).unwrap();
        git(&root, &["config", "user.email", "t@t.t"]).unwrap();
        git(&root, &["config", "user.name", "T"]).unwrap();
        std::fs::write(root.join("a.bin"), [0u8, 1, 2, 3]).unwrap();
        git(&root, &["add", "."]).unwrap();
        git(&root, &["commit", "-qm", "i"]).unwrap();
        std::fs::write(root.join("a.bin"), [0u8, 9, 9, 9]).unwrap();

        let list = changes(&root).unwrap();
        let entry = list.iter().find(|c| c.path == "a.bin").expect("the file is listed");
        assert_eq!((entry.additions, entry.deletions), (0, 0));
    }
}

#[cfg(test)]
mod grep_line_tests {
    use super::*;

    #[test]
    fn an_ordinary_hit_splits_into_path_line_text() {
        let ((p, n), t) = split_grep_line("src/a.ts:12:let x = 1;").unwrap();
        assert_eq!((p.as_str(), n, t.as_str()), ("src/a.ts", 12, "let x = 1;"));
    }

    #[test]
    fn a_path_holding_a_colon_is_kept_whole() {
        // `sub/a:1:x.txt` — splitting three ways from the left gave `sub`.
        let ((p, n), t) = split_grep_line("sub/a:1:x.txt:7:needle in sub").unwrap();
        assert_eq!((p.as_str(), n, t.as_str()), ("sub/a:1:x.txt", 7, "needle in sub"));
    }

    #[test]
    fn a_text_that_looks_like_more_columns_is_left_alone() {
        let ((p, n), t) = split_grep_line("a.ts:3:x: 1: 2").unwrap();
        assert_eq!((p.as_str(), n, t.as_str()), ("a.ts", 3, "x: 1: 2"));
    }

    #[test]
    fn a_line_without_a_number_is_not_a_hit() {
        assert!(split_grep_line("no number here").is_none());
        assert!(split_grep_line("path:abc:text").is_none());
    }
}

#[cfg(test)]
mod numstat_rename_tests {
    use super::*;

    #[test]
    fn a_rename_is_keyed_by_its_new_path() {
        // Porcelain names the new path; numstat names the expression. Keying on
        // the expression made every renamed file count as 0/0.
        assert_eq!(rename_target("a.txt => c.txt"), "c.txt");
    }

    #[test]
    fn a_rename_inside_a_directory_joins_the_pieces() {
        assert_eq!(rename_target("sub/{b.txt => d.txt}"), "sub/d.txt");
        assert_eq!(rename_target("src/old/{a.ts => b.ts}"), "src/old/b.ts");
    }

    #[test]
    fn an_ordinary_path_is_returned_unchanged() {
        assert_eq!(rename_target("src/a.ts"), "src/a.ts");
    }
}

#[cfg(test)]
mod write_guard_tests {
    use super::*;

    fn scratch() -> (std::path::PathBuf, std::path::PathBuf) {
        let uniq = format!("diffs-write-{}-{}", std::process::id(), std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos());
        let root = std::env::temp_dir().join(&uniq);
        let outside = std::env::temp_dir().join(format!("{}-outside", &uniq));
        std::fs::create_dir_all(&root).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        (root, outside)
    }

    #[test]
    fn a_symlink_out_of_the_tree_is_refused() {
        // `notes.md -> ../../outside/secret.txt` has a parent inside the repo, so
        // checking only the parent let the write follow the link out of the tree.
        let (root, outside) = scratch();
        let secret = outside.join("secret.txt");
        std::fs::write(&secret, "original").unwrap();
        #[cfg(unix)]
        std::os::unix::fs::symlink(&secret, root.join("notes.md")).unwrap();
        #[cfg(not(unix))]
        return;

        let refused = write_file(&root, "notes.md", "overwritten");
        assert!(refused.is_err(), "a symlink out of the tree must be refused");
        assert_eq!(std::fs::read_to_string(&secret).unwrap(), "original");
    }

    #[test]
    fn an_ordinary_file_inside_the_tree_is_written() {
        let (root, _outside) = scratch();
        std::fs::write(root.join("a.txt"), "old").unwrap();
        write_file(&root, "a.txt", "new").unwrap();
        assert_eq!(std::fs::read_to_string(root.join("a.txt")).unwrap(), "new");
    }
}

#[cfg(test)]
mod conflict_marker_tests {
    use super::*;

    #[test]
    fn a_widened_marker_is_still_a_marker() {
        // Git widens to eight when the content already has seven at line start.
        // The parser matched exactly seven and lost every hunk in such a file.
        let text = "a\n<<<<<<<< HEAD\nours\n========\ntheirs\n>>>>>>>> other\nb\n";
        let hunks = parse_conflict_markers(text);
        assert_eq!(hunks.len(), 1);
        assert_eq!(hunks[0].ours, "ours");
        assert_eq!(hunks[0].theirs, "theirs");
        assert_eq!(hunks[0].ours_label, "HEAD");
        assert_eq!(hunks[0].theirs_label, "other");
    }

    #[test]
    fn the_usual_seven_width_still_parses() {
        let text = "<<<<<<< HEAD\nx\n=======\ny\n>>>>>>> main\n";
        let hunks = parse_conflict_markers(text);
        assert_eq!(hunks.len(), 1);
        assert_eq!(hunks[0].ours, "x");
        assert_eq!(hunks[0].theirs, "y");
    }

    #[test]
    fn a_diff3_ancestor_section_is_dropped_not_folded_into_ours() {
        // With merge.conflictStyle=diff3 the base sits between ours and the
        // separator; it used to be concatenated into `ours`.
        let text = "<<<<<<< ours\nmine\n||||||| base\noriginal\n=======\ntheirs\n>>>>>>> other\n";
        let hunks = parse_conflict_markers(text);
        assert_eq!(hunks.len(), 1);
        assert!(!hunks[0].ours.contains("original"), "base leaked into ours: {}", hunks[0].ours);
        assert_eq!(hunks[0].theirs, "theirs");
    }

    #[test]
    fn text_without_markers_yields_nothing() {
        assert!(parse_conflict_markers("just\nordinary\nlines\n").is_empty());
    }
}
