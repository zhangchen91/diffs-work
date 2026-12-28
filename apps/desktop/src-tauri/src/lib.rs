//! The desktop client: Tauri commands over [`git`], plus the window.
//!
//! The front end renders diffs with diffs.work's own engine, so the commands
//! here return file contents rather than patch text: the engine decides what a
//! change looks like, and the two surfaces (browser tab, desktop window) never
//! disagree about it.

mod git;
mod terminal;

use std::path::PathBuf;
use std::process::Command;

use tauri::Manager;

use git::{Change, FileDiff, Repo};

/// The set of repositories this window is showing.
///
/// Held in Tauri's state rather than the front end so a reload of the web view
/// keeps the list, and so `describe_all` can refresh them in one call.
#[derive(Default)]
struct Workspace {
    repos: parking_lot::Mutex<Vec<PathBuf>>,
    /// The command line, so the front end can tell a scripted run from a normal
    /// one (`--demo` opens the terminal, so a screenshot shows every panel).
    args: parking_lot::Mutex<Vec<String>>,
}

/// Append a line to the UI diagnostic log (`--demo` runs only).
#[tauri::command]
fn ui_log(line: String) {
    if let Ok(mut f) = std::fs::OpenOptions::new()
        .create(true)
        .append(true)
        .open(std::env::temp_dir().join("diffs-ui.log"))
    {
        use std::io::Write;
        let _ = writeln!(f, "{line}");
    }
}

/// The flags this window was started with.
#[tauri::command]
fn launch_args(workspace: tauri::State<'_, Workspace>) -> Vec<String> {
    workspace.args.lock().clone()
}

/// Wrap a `git` failure as a string Tauri can carry to the front end.
fn fail<T>(e: impl std::fmt::Display) -> Result<T, String> {
    Err(e.to_string())
}

/// Add a repository (or a folder holding several) to the window.
///
/// A folder that is itself a repository wins; otherwise each immediate child
/// that is one is added, so dropping `~/work` fills the sidebar the way
/// DiffCode's group does.
#[tauri::command]
fn add_repo(workspace: tauri::State<'_, Workspace>, path: String) -> Result<Vec<Repo>, String> {
    let root = PathBuf::from(&path);
    if !root.is_dir() {
        return fail(format!("{path} is not a directory"));
    }
    let mut found: Vec<PathBuf> = Vec::new();
    if git::is_repo_root(&root) {
        found.push(root.clone());
    } else if let Some(top) = git::repo_root_of(&root) {
        found.push(top);
    } else if let Ok(entries) = std::fs::read_dir(&root) {
        for entry in entries.flatten() {
            let child = entry.path();
            if child.is_dir() && git::is_repo_root(&child) {
                found.push(child);
            }
        }
    }
    if found.is_empty() {
        return fail(format!("no git repository in {path}"));
    }
    {
        let mut repos = workspace.repos.lock();
        for path in found {
            if !repos.contains(&path) {
                repos.push(path);
            }
        }
        save_repos(&repos);
    }
    describe_all(workspace)
}

/// Remove a repository from the window (its files are untouched).
#[tauri::command]
fn remove_repo(workspace: tauri::State<'_, Workspace>, path: String) -> Result<Vec<Repo>, String> {
    {
        let mut repos = workspace.repos.lock();
        repos.retain(|p| p.display().to_string() != path);
        save_repos(&repos);
    }
    describe_all(workspace)
}

/// Refresh the headline of every repository in the window.
#[tauri::command]
fn describe_all(workspace: tauri::State<'_, Workspace>) -> Result<Vec<Repo>, String> {
    let paths = workspace.repos.lock().clone();
    Ok(paths
        .iter()
        .filter_map(|p| git::describe(p).ok())
        .collect())
}

/// The changed paths of one repository.
#[tauri::command]
async fn list_changes(path: String) -> Result<Vec<Change>, String> {
    git::changes(&PathBuf::from(path)).or_else(fail)
}

/// Both sides of one changed file, for the renderer to diff.
#[tauri::command]
fn read_file_diff(path: String, file: String) -> Result<FileDiff, String> {
    git::file_diff(&PathBuf::from(path), &file).or_else(fail)
}

/// Put one file back to `HEAD` (untracked files are removed instead).
///
/// The front end asks first; this is the only command that writes to a working
/// tree, and it never touches the index of a file it was not given.
#[tauri::command]
fn revert_file(path: String, file: String, untracked: bool) -> Result<(), String> {
    let root = PathBuf::from(&path);
    if untracked {
        std::fs::remove_file(root.join(&file)).map_err(|e| e.to_string())?;
        return Ok(());
    }
    // `restore` also unstages, so a reverted file leaves the change list whole.
    git::run(&root, &["restore", "--staged", "--worktree", "--", &file]).or_else(fail)
}

/// Accept one file as it is: stage it, so a commit would take it.
#[tauri::command]
fn keep_file(path: String, file: String) -> Result<(), String> {
    git::run(&PathBuf::from(path), &["add", "--", &file]).or_else(fail)
}

/// Which paths are staged, and which still have unstaged work.
#[tauri::command]
async fn stage_state(path: String) -> Result<git::StageState, String> {
    git::stage_state(&PathBuf::from(path)).or_else(fail)
}

/// Stage or unstage one path.
#[tauri::command]
async fn set_stage(path: String, file: String, staged: bool) -> Result<(), String> {
    git::stage(&PathBuf::from(path), &file, staged).or_else(fail)
}

/// Commit what is staged, returning the new short id.
#[tauri::command]
fn commit(path: String, message: String) -> Result<String, String> {
    git::commit(&PathBuf::from(path), &message).or_else(fail)
}

/// The recent history of the current branch, with a text graph.
#[tauri::command]
fn log(path: String, limit: Option<usize>) -> Result<Vec<git::CommitRow>, String> {
    git::log(&PathBuf::from(path), limit.unwrap_or(200)).or_else(fail)
}

/// Local branches, the current one marked with `*`.
#[tauri::command]
fn branches(path: String) -> Result<Vec<String>, String> {
    git::branches(&PathBuf::from(path)).or_else(fail)
}

/// Check out a local branch.
#[tauri::command]
fn checkout(path: String, branch: String) -> Result<(), String> {
    git::checkout(&PathBuf::from(path), &branch).or_else(fail)
}

/// The files one commit touched.
#[tauri::command]
fn commit_files(path: String, sha: String) -> Result<Vec<git::CommitFile>, String> {
    git::commit_files(&PathBuf::from(path), &sha).or_else(fail)
}

/// One file's diff within a commit, as patch text.
#[tauri::command]
fn commit_diff(path: String, sha: String, file: String) -> Result<String, String> {
    git::commit_diff(&PathBuf::from(path), &sha, &file).or_else(fail)
}

/// Create the shell session for a repository.
#[tauri::command]
fn terminal_start(
    terms: tauri::State<'_, terminal::Terminals>,
    path: String,
) -> Result<terminal::TerminalOutput, String> {
    terminal::start(&terms, &path)
}

/// Run one command in the repository's shell.
#[tauri::command]
async fn terminal_send(
    app: tauri::AppHandle,
    terms: tauri::State<'_, terminal::Terminals>,
    path: String,
    line: String,
) -> Result<terminal::TerminalOutput, String> {
    terminal::run(&terms, &app, &path, &line)
}

/// Read the transcript so far.
#[tauri::command]
fn terminal_read(
    terms: tauri::State<'_, terminal::Terminals>,
    path: String,
) -> Result<terminal::TerminalOutput, String> {
    terminal::read(&terms, &path)
}

/// Clear the transcript.
#[tauri::command]
fn terminal_clear(terms: tauri::State<'_, terminal::Terminals>, path: String) -> Result<(), String> {
    terminal::clear(&terms, &path)
}

/// The unmerged paths, with their conflict blocks.
#[tauri::command]
fn conflicts(path: String) -> Result<Vec<git::Conflict>, String> {
    git::conflicts(&PathBuf::from(path)).or_else(fail)
}

/// Resolve one conflicted file with one side.
#[tauri::command]
fn resolve_conflict(path: String, file: String, choice: String) -> Result<(), String> {
    git::resolve(&PathBuf::from(path), &file, &choice).or_else(fail)
}

/// Resolve one conflicted file with text the panel composed.
#[tauri::command]
fn resolve_conflict_with(path: String, file: String, text: String) -> Result<(), String> {
    git::resolve_with(&PathBuf::from(path), &file, &text).or_else(fail)
}

/// Whether a merge is in progress.
#[tauri::command]
fn is_merging(path: String) -> bool {
    git::merging(&PathBuf::from(path))
}

/// Stage only the named change lines of one file.
#[tauri::command]
/// Stage lines of one file. `excluded` inverts the meaning of `keys`: the
/// default is the inclusion model (list what goes in); with `excluded` the list
/// names what stays out and everything else goes in.
fn stage_lines(
    path: String,
    file: String,
    keep: Vec<String>,
    excluded: Option<bool>,
) -> Result<(), String> {
    git::stage_lines_model(&PathBuf::from(path), &file, &keep, excluded.unwrap_or(false)).or_else(fail)
}

/// The commit graph with lane assignments.
#[tauri::command]
fn graph(path: String, limit: Option<usize>) -> Result<Vec<git::GraphRow>, String> {
    match git::graph(&PathBuf::from(&path), limit.unwrap_or(300)) {
        Ok(rows) => {
            if let Ok(mut f) = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(std::env::temp_dir().join("diffs-graph.log"))
            {
                use std::io::Write;
                let _ = writeln!(f, "{path}: {} rows", rows.len());
            }
            Ok(rows)
        }
        Err(e) => {
            if let Ok(mut f) = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(std::env::temp_dir().join("diffs-graph.log"))
            {
                use std::io::Write;
                let _ = writeln!(f, "{path}: ERROR {e}");
            }
            fail(e)
        }
    }
}

/// Serve the staged viewer on a loopback port and return its URL.
///
/// One thread, one file at a time: this only ever serves the handful of files a
/// single window loads, from a directory the app itself shipped.
fn serve_viewer(root: std::path::PathBuf) -> Option<String> {
    use std::io::{Read, Write};
    let listener = std::net::TcpListener::bind("127.0.0.1:0").ok()?;
    let port = listener.local_addr().ok()?.port();
    std::thread::spawn(move || {
        for stream in listener.incoming() {
            let Ok(mut stream) = stream else { continue };
            let mut buf = [0u8; 4096];
            let n = stream.read(&mut buf).unwrap_or(0);
            let req = String::from_utf8_lossy(&buf[..n]).to_string();
            let path = req
                .split_whitespace()
                .nth(1)
                .unwrap_or("/")
                .split('?')
                .next()
                .unwrap_or("/")
                .to_string();
            let rel = if path == "/" { "index.html".to_string() } else { path.trim_start_matches('/').to_string() };
            let file = root.join(&rel);
            // Refuse anything that escapes the viewer directory.
            let ok = file.starts_with(&root) && file.is_file();
            let (code, mime, body) = if ok {
                let bytes = std::fs::read(&file).unwrap_or_default();
                let mime = match file.extension().and_then(|e| e.to_str()).unwrap_or("") {
                    "js" => "text/javascript",
                    "css" => "text/css",
                    "svg" => "image/svg+xml",
                    "html" => "text/html; charset=utf-8",
                    "wasm" => "application/wasm",
                    "json" => "application/json",
                    _ => "application/octet-stream",
                };
                (200, mime, bytes)
            } else {
                (404, "text/plain", b"not found".to_vec())
            };
            let _ = write!(
                stream,
                "HTTP/1.1 {code} OK\r\nContent-Type: {mime}\r\nContent-Length: {}\r\nConnection: close\r\n\r\n",
                body.len()
            );
            let _ = stream.write_all(&body);
            let _ = stream.flush();
        }
    });
    Some(format!("http://127.0.0.1:{port}/"))
}

/// The repository's file tree.
#[tauri::command]
fn tree(path: String) -> Result<Vec<git::TreeEntry>, String> {
    git::tree(&PathBuf::from(path)).or_else(fail)
}

/// Search the working tree with `git grep`.
#[tauri::command]
fn search(path: String, query: String, limit: Option<usize>) -> Result<Vec<git::SearchHit>, String> {
    git::search(&PathBuf::from(path), &query, limit.unwrap_or(200)).or_else(fail)
}

/// Both sides of a changed file as base64, for the document formats.
#[tauri::command]
fn read_file_diff_bytes(path: String, file: String) -> Result<git::BinaryDiff, String> {
    git::file_diff_bytes(&PathBuf::from(path), &file).or_else(fail)
}

/// `git blame` for one file.
#[tauri::command]
fn blame(path: String, file: String) -> Result<Vec<git::BlameLine>, String> {
    git::blame(&PathBuf::from(path), &file).or_else(fail)
}


/// Fetch every remote (read-only).
#[tauri::command]
async fn git_fetch(path: String) -> Result<git::GitOutcome, String> {
    git::fetch(&PathBuf::from(path)).or_else(fail)
}

/// Pull the current branch, fast-forward only.
#[tauri::command]
async fn git_pull(path: String) -> Result<git::GitOutcome, String> {
    git::pull(&PathBuf::from(path)).or_else(fail)
}

/// Push the current branch.
#[tauri::command]
async fn git_push(path: String) -> Result<git::GitOutcome, String> {
    git::push(&PathBuf::from(path)).or_else(fail)
}

/// Amend the last commit with what is staged.
#[tauri::command]
fn git_amend(path: String) -> Result<git::GitOutcome, String> {
    git::amend(&PathBuf::from(path)).or_else(fail)
}

/// Stash the working tree.
#[tauri::command]
fn git_stash(path: String, message: String) -> Result<git::GitOutcome, String> {
    git::stash(&PathBuf::from(path), &message).or_else(fail)
}

/// The stash list.
#[tauri::command]
fn git_stashes(path: String) -> Result<Vec<git::StashEntry>, String> {
    git::stashes(&PathBuf::from(path)).or_else(fail)
}

/// Apply (and drop, unless kept) one stash entry.
#[tauri::command]
fn git_stash_apply(path: String, reference: String, keep: bool) -> Result<git::GitOutcome, String> {
    git::stash_apply(&PathBuf::from(path), &reference, keep).or_else(fail)
}

/// Drop one stash entry.
#[tauri::command]
fn git_stash_drop(path: String, reference: String) -> Result<git::GitOutcome, String> {
    git::stash_drop(&PathBuf::from(path), &reference).or_else(fail)
}

/// Continue a merge after resolving conflicts.
#[tauri::command]
fn git_merge_continue(path: String) -> Result<git::GitOutcome, String> {
    git::merge_continue(&PathBuf::from(path)).or_else(fail)
}

/// Abandon the merge in progress.
#[tauri::command]
fn git_merge_abort(path: String) -> Result<git::GitOutcome, String> {
    git::merge_abort(&PathBuf::from(path)).or_else(fail)
}

/// Reveal a file in Finder.
#[tauri::command]
fn reveal_file(path: String, file: String) -> Result<(), String> {
    git::reveal(&PathBuf::from(path), &file).or_else(fail)
}

/// Delete a branch.
#[tauri::command]
fn branch_delete(path: String, name: String, force: bool) -> Result<git::GitOutcome, String> {
    git::delete_branch(&PathBuf::from(path), &name, force).or_else(fail)
}

/// Rename a branch.
#[tauri::command]
fn branch_rename(path: String, from: String, to: String) -> Result<git::GitOutcome, String> {
    git::rename_branch(&PathBuf::from(path), &from, &to).or_else(fail)
}

/// Create a branch and switch to it.
#[tauri::command]
fn branch_create(path: String, name: String) -> Result<git::GitOutcome, String> {
    git::create_branch(&PathBuf::from(path), &name).or_else(fail)
}

/// Merge a branch into the current one.
#[tauri::command]
fn branch_merge(path: String, name: String) -> Result<git::GitOutcome, String> {
    git::merge_branch(&PathBuf::from(path), &name).or_else(fail)
}

/// The configured remotes.
#[tauri::command]
fn git_remotes(path: String) -> Result<Vec<String>, String> {
    git::remotes(&PathBuf::from(path)).or_else(fail)
}

/// Commit several repositories with one message.
#[tauri::command]
fn commit_group(paths: Vec<String>, message: String) -> Vec<git::GroupCommitResult> {
    git::commit_group(&paths, &message)
}

/// The commits that touched one file.
#[tauri::command]
fn file_history(path: String, file: String, limit: Option<usize>) -> Result<Vec<git::FileCommit>, String> {
    git::file_history(&PathBuf::from(path), &file, limit.unwrap_or(50)).or_else(fail)
}

/// One file's two sides at one commit.
#[tauri::command]
fn commit_file_diff(path: String, sha: String, file: String) -> Result<git::FileDiff, String> {
    git::commit_file_diff(&PathBuf::from(path), &sha, &file).or_else(fail)
}

/// One file's two sides between the working tree and a ref.
#[tauri::command]
fn compare_with(path: String, file: String, rev: String) -> Result<git::FileDiff, String> {
    git::compare_with(&PathBuf::from(path), &file, &rev).or_else(fail)
}

/// Save an edited file back to disk.
#[tauri::command]
fn save_file(path: String, file: String, text: String) -> Result<(), String> {
    git::write_file(&PathBuf::from(path), &file, &text).or_else(fail)
}

/// Keep a copy of the current working-tree bytes for a set of files.
///
/// The client calls this before a discard and keeps the handle in memory; the
/// undo entry is only as long-lived as the window, which is the same promise the
/// reference client makes.
#[tauri::command]
fn snapshot_files(path: String, files: Vec<String>) -> Vec<(String, Option<String>)> {
    git::snapshot(&PathBuf::from(path), &files)
        .into_iter()
        .map(|s| (s.file, s.content.map(|b| String::from_utf8_lossy(&b).into_owned())))
        .collect()
}

/// Write a snapshot back, undoing a discard.
#[tauri::command]
fn restore_files(path: String, files: Vec<(String, Option<String>)>) -> Result<(), String> {
    let root = PathBuf::from(path);
    let snaps: Vec<git::Snapshot> = files
        .into_iter()
        .map(|(file, content)| git::Snapshot { file, content: content.map(|c| c.into_bytes()) })
        .collect();
    git::restore(&root, &snaps).or_else(fail)
}

/// Which flow branches this repository has.
#[tauri::command]
fn flow_state(path: String) -> Result<git::FlowState, String> {
    git::flow_state(&PathBuf::from(path)).or_else(fail)
}

/// Create `develop` from the mainline.
#[tauri::command]
fn flow_init(path: String) -> Result<git::GitOutcome, String> {
    git::flow_init(&PathBuf::from(path)).or_else(fail)
}

/// Start a feature, release or hotfix branch.
#[tauri::command]
fn flow_start(path: String, kind: String, name: String) -> Result<git::GitOutcome, String> {
    git::flow_start(&PathBuf::from(path), &kind, &name).or_else(fail)
}

/// Finish a flow branch.
#[tauri::command]
fn flow_finish(path: String, kind: String, name: String) -> Result<git::GitOutcome, String> {
    git::flow_finish(&PathBuf::from(path), &kind, &name).or_else(fail)
}

/// The worktrees of a repository.
#[tauri::command]
fn git_worktrees(path: String) -> Result<Vec<git::Worktree>, String> {
    git::worktrees(&PathBuf::from(path)).or_else(fail)
}

/// Create a branch at a commit.
#[tauri::command]
fn branch_at(path: String, name: String, at: String) -> Result<git::GitOutcome, String> {
    git::branch_at(&PathBuf::from(path), &name, &at).or_else(fail)
}

/// Tag a commit.
#[tauri::command]
fn tag_at(path: String, name: String, at: String) -> Result<git::GitOutcome, String> {
    git::tag_at(&PathBuf::from(path), &name, &at).or_else(fail)
}

/// Check out a revision.
#[tauri::command]
fn checkout_rev(path: String, rev: String) -> Result<git::GitOutcome, String> {
    git::checkout_rev(&PathBuf::from(path), &rev).or_else(fail)
}

/// One commit's diff.
#[tauri::command]
fn commit_patch(path: String, rev: String) -> Result<git::FileDiff, String> {
    git::commit_patch(&PathBuf::from(path), &rev).or_else(fail)
}

/// The working tree against a revision.
#[tauri::command]
fn diff_against(path: String, rev: String) -> Result<git::FileDiff, String> {
    git::diff_against(&PathBuf::from(path), &rev).or_else(fail)
}

/// Commits not yet on the upstream.
#[tauri::command]
fn unpushed_commits(path: String) -> Result<Vec<String>, String> {
    git::unpushed(&PathBuf::from(path)).or_else(fail)
}

/// Read a file by absolute path, for a comparison outside any repository.
///
/// Only the compare-two-files action uses it, and only on a path the reader
/// picked in a dialog — the front end never names a path on its own.
#[tauri::command]
fn read_any(path: String) -> Result<String, String> {
    std::fs::read_to_string(&path).map_err(|e| format!("{path}: {e}"))
}

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .manage(Workspace::with_saved())
        .manage(terminal::Terminals::default())
        .setup(|app| {
            if let Ok(mut f) = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(std::env::temp_dir().join("diffs-ui.log"))
            {
                use std::io::Write;
                let _ = writeln!(f, "setup reached; windows: {:?}", app.webview_windows().keys().collect::<Vec<_>>());
            }
            // Load the viewer from the shipped resource directory over a
            // loopback server. Embedding it via `frontendDist` produced a bundle
            // with no HTML in it here; this works the same in a dev run.
            if let Some(win) = app.get_webview_window("main") {
                let dist = app.path().resource_dir().ok().map(|d| d.join("dist"));
                let log = |msg: String| {
                    if let Ok(mut f) = std::fs::OpenOptions::new()
                        .create(true)
                        .append(true)
                        .open(std::env::temp_dir().join("diffs-ui.log"))
                    {
                        use std::io::Write;
                        let _ = writeln!(f, "{msg}");
                    }
                };
                match dist {
                    Some(d) if d.join("index.html").exists() => match serve_viewer(d.clone()) {
                        Some(url) => {
                            log(format!("serving {url} from {}", d.display()));
                            if let Ok(parsed) = tauri::Url::parse(&url) {
                                log(format!("loading {parsed}"));
                                let _ = win.eval(&format!("window.location.replace({parsed:?})"));
                            }
                        }
                        None => log("serve_viewer returned None".into()),
                    },
                    other => log(format!("no dist: {other:?}")),
                }
            }
            let workspace = app.state::<Workspace>();
            {
                let mut args = workspace.args.lock();
                *args = std::env::args().skip(1).collect();
            }
            if let Some(arg) = std::env::args().skip(1).find(|a| !a.starts_with("--")) {
                if let Ok(repos) = add_repo(workspace, arg) {
                    let _ = repos;
                }
            }
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            add_repo,
            remove_repo,
            launch_args,
            ui_log,
            describe_all,
            list_changes,
            read_file_diff,
            read_file_diff_bytes,
            revert_file,
            keep_file,
            stage_state,
            set_stage,
            commit,
            log,
            branches,
            checkout,
            commit_files,
            commit_diff,
            commit_patch,
            terminal_start,
            terminal_send,
            terminal_read,
            terminal_clear,
            conflicts,
            resolve_conflict,
            resolve_conflict_with,
            is_merging,
            stage_lines,
            graph,
            tree,
            search,
            blame,
            git_fetch,
            git_pull,
            git_push,
            git_amend,
            git_stash,
            git_stashes,
            git_stash_apply,
            git_stash_drop,
            git_merge_continue,
            git_merge_abort,
            reveal_file,
            branch_delete,
            branch_rename,
            branch_create,
            branch_merge,
            git_remotes,
            commit_group,
            file_history,
            commit_file_diff,
            compare_with,
            save_file,
            snapshot_files,
            restore_files,
            flow_state,
            flow_init,
            flow_start,
            flow_finish,
            memory_mb,
            import_diffcode_projects,
            git_worktrees,
            branch_at,
            tag_at,
            checkout_rev,
            diff_against,
            unpushed_commits,
            read_any,
        ])
        .run(tauri::generate_context!())
        .expect("error while running diffs.work desktop");
}


/// This process's resident memory in MB.
///
/// `task_info` and `proc_pid_rusage` both returned nothing usable from inside
/// this bundle, so this asks `ps` for the same number the reference client shows.
/// It is one short-lived process every few seconds; the alternative was a status
/// item that always read `0 MB`.
#[tauri::command]
fn memory_mb() -> f64 {
    let pid = std::process::id().to_string();
    let out = Command::new("ps")
        .args(["-o", "rss=", "-p", &pid])
        .output();
    match out {
        Ok(o) => {
            let text = String::from_utf8_lossy(&o.stdout);
            let kb: f64 = text.trim().parse().unwrap_or(0.0);
            kb / 1024.0
        }
        Err(_) => 0.0,
    }
}

/// Where the repository list is remembered between launches.
///
/// A review client that forgets what you opened is a client you re-teach every
/// morning; the reference client keeps this in its own defaults domain.
fn repos_file() -> PathBuf {
    let base = std::env::var("HOME").unwrap_or_else(|_| ".".into());
    PathBuf::from(base)
        .join("Library/Application Support/work.diffs.desktop")
        .join("repos.json")
}

/// Read the remembered repository paths.
fn load_repos() -> Vec<PathBuf> {
    let Ok(text) = std::fs::read_to_string(repos_file()) else {
        return Vec::new();
    };
    serde_json::from_str::<Vec<String>>(&text)
        .unwrap_or_default()
        .into_iter()
        .map(PathBuf::from)
        .filter(|p| p.is_dir())
        .collect()
}

/// Remember the paths that still exist.
fn save_repos(repos: &[PathBuf]) {
    let path = repos_file();
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let list: Vec<String> = repos.iter().map(|p| p.display().to_string()).collect();
    if let Ok(text) = serde_json::to_string_pretty(&list) {
        let _ = std::fs::write(path, text);
    }
}

impl Workspace {
    fn with_saved() -> Self {
        Workspace {
            repos: parking_lot::Mutex::new(load_repos()),
            args: parking_lot::Mutex::new(Vec::new()),
        }
    }
}

/// Adopt the project list the reference client already has, if any.
///
/// The paths live in that app's preferences domain; reading them means a new
/// install opens the repositories the person was already working in instead of
/// an empty window.
#[tauri::command]
fn import_diffcode_projects() -> Vec<String> {
    let out = Command::new("defaults")
        .args(["read", "com.nanshanbei.DiffCode", "projects"])
        .output();
    let Ok(o) = out else { return Vec::new() };
    let text = String::from_utf8_lossy(&o.stdout).to_string();
    let mut found = Vec::new();
    for line in text.lines() {
        let t = line.trim().trim_end_matches(',').trim();
        if t.starts_with('"') && t.ends_with('"') {
            let p = t.trim_matches('"').to_string();
            if PathBuf::from(&p).is_dir() {
                found.push(p);
            }
        }
    }
    found
}
