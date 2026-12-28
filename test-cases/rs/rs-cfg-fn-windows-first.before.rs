#[cfg(windows)]
fn home() -> PathBuf {
    env::var("USERPROFILE").into()
}

fn other() {}

#[cfg(unix)]
fn home() -> PathBuf {
    env::var("HOME").into()
}
