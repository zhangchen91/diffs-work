//! A shell for the repository, for the same reason DiffCode has one: an agent
//! runs there, and the edits it makes show up in the diff as they land.
//!
//! Each command runs as its own `$SHELL -lc` process instead of through a
//! persistent pty. A shell without a terminal buffers stdout until it exits, so
//! a long-lived child would stream nothing; running one process per command
//! gives every line as it is produced. The working directory is tracked here so
//! `cd` still persists from one command to the next, and the transcript is kept
//! so the panel reads like a terminal.

use std::path::PathBuf;
use std::process::{Command, Stdio};
use std::sync::{Arc, Mutex};

use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter};

/// The shell state for one repository.
#[derive(Default)]
pub struct Terminals {
    sessions: Mutex<Vec<(String, Arc<Session>)>>,
}

#[derive(Default)]
pub struct Session {
    /// Where the next command runs; `cd` moves it.
    cwd: Mutex<PathBuf>,
    /// The transcript, including the command echoes and their output.
    log: Mutex<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct TerminalOutput {
    pub path: String,
    pub text: String,
    /// Bumped whenever the transcript changes, so a poll can skip unchanged reads.
    pub generation: u64,
}

impl Session {
    fn append(&self, text: &str) {
        if let Ok(mut log) = self.log.lock() {
            log.push_str(text);
            // A transcript grows for as long as the session lives, and the
            // session lives as long as the process. Keep the tail — a build log
            // is read from the bottom — rather than the whole history.
            const LIMIT: usize = 2 * 1024 * 1024;
            if log.len() > LIMIT {
                let cut = log.len() - LIMIT / 2;
                // Step forward to a line boundary so the tail starts on a line.
                let at = log[cut..].find('\n').map(|i| cut + i + 1).unwrap_or(cut);
                log.drain(..at);
            }
        }
    }
}

fn session_for(terminals: &Terminals, repo: &str) -> Result<Arc<Session>, String> {
    let mut sessions = terminals.sessions.lock().map_err(|e| e.to_string())?;
    if let Some((_, s)) = sessions.iter().find(|(p, _)| p == repo) {
        return Ok(Arc::clone(s));
    }
    let dir = PathBuf::from(repo);
    if !dir.is_dir() {
        return Err(format!("{repo} is not a directory"));
    }
    let session = Arc::new(Session {
        cwd: Mutex::new(dir),
        log: Mutex::new(String::new()),
    });
    sessions.push((repo.to_string(), Arc::clone(&session)));
    Ok(session)
}

fn snapshot(path: &str, session: &Session) -> TerminalOutput {
    let text = session.log.lock().map(|l| l.clone()).unwrap_or_default();
    // The transcript length is a stable, monotonic generation: it changes only
    // when the text does, so the front end can compare it cheaply.
    TerminalOutput {
        path: path.to_string(),
        generation: text.len() as u64,
        text,
    }
}

/// Create the session for a repository and return the (usually empty) transcript.
pub fn start(terminals: &Terminals, repo: &str) -> Result<TerminalOutput, String> {
    let session = session_for(terminals, repo)?;
    Ok(snapshot(repo, &session))
}

/// Run one command and append its output to the transcript.
///
/// `cd` is handled here rather than by the child, because each command is a new
/// process: the directory it names is stored for the next command.
pub fn run(
    terminals: &Terminals,
    app: &AppHandle,
    repo: &str,
    line: &str,
) -> Result<TerminalOutput, String> {
    let session = session_for(terminals, repo)?;
    let trimmed = line.trim();
    session.append(&format!("$ {line}\n"));

    if trimmed.is_empty() {
        let out = snapshot(repo, &session);
        let _ = app.emit("terminal-output", out.clone());
        return Ok(out);
    }

    // `cd` and `cd <dir>`: resolve against the tracked directory, so `cd ..` and
    // a relative path both work across commands.
    if trimmed == "cd" || trimmed.starts_with("cd ") {
        let target = trimmed.strip_prefix("cd").map(str::trim).unwrap_or("");
        let base = session.cwd.lock().map(|c| c.clone()).unwrap_or_else(|_| PathBuf::from(repo));
        let next = if target.is_empty() {
            std::env::var("HOME").map(PathBuf::from).unwrap_or(base)
        } else {
            base.join(shellexpand_tilde(target))
        };
        match std::fs::canonicalize(&next) {
            Ok(resolved) if resolved.is_dir() => {
                if let Ok(mut cwd) = session.cwd.lock() {
                    *cwd = resolved.clone();
                }
                session.append(&format!("{}\n", resolved.display()));
            }
            _ => session.append(&format!("cd: no such directory: {target}\n")),
        }
        let out = snapshot(repo, &session);
        let _ = app.emit("terminal-output", out.clone());
        return Ok(out);
    }

    let shell = std::env::var("SHELL").unwrap_or_else(|_| "/bin/zsh".into());
    let cwd = session
        .cwd
        .lock()
        .map(|c| c.clone())
        .unwrap_or_else(|_| PathBuf::from(repo));
    let output = Command::new(&shell)
        .arg("-lc")
        .arg(line)
        .current_dir(&cwd)
        .env("TERM", "dumb")
        .stdin(Stdio::null())
        .output()
        .map_err(|e| format!("could not run {shell}: {e}"))?;

    let mut text = String::from_utf8_lossy(&output.stdout).into_owned();
    let stderr = String::from_utf8_lossy(&output.stderr);
    if !stderr.is_empty() {
        text.push_str(&stderr);
    }
    if text.is_empty() {
        text.push_str(&format!("（退出码 {}）\n", output.status.code().unwrap_or(-1)));
    }
    session.append(&text);

    let out = snapshot(repo, &session);
    let _ = app.emit("terminal-output", out.clone());
    Ok(out)
}

/// `~/x` → `$HOME/x`; anything else is returned unchanged.
fn shellexpand_tilde(path: &str) -> String {
    match path.strip_prefix("~/") {
        Some(rest) => match std::env::var("HOME") {
            Ok(home) => format!("{home}/{rest}"),
            Err(_) => path.to_string(),
        },
        None => path.to_string(),
    }
}

/// The transcript so far.
pub fn read(terminals: &Terminals, repo: &str) -> Result<TerminalOutput, String> {
    let sessions = terminals.sessions.lock().map_err(|e| e.to_string())?;
    match sessions.iter().find(|(p, _)| p == repo) {
        Some((_, s)) => Ok(snapshot(repo, s)),
        None => Ok(TerminalOutput { path: repo.to_string(), text: String::new(), generation: 0 }),
    }
}

/// Clear the transcript (the tracked directory stays where it was).
pub fn clear(terminals: &Terminals, repo: &str) -> Result<(), String> {
    let sessions = terminals.sessions.lock().map_err(|e| e.to_string())?;
    if let Some((_, s)) = sessions.iter().find(|(p, _)| p == repo) {
        if let Ok(mut log) = s.log.lock() {
            log.clear();
        }
    }
    Ok(())
}
