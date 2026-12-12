#[cfg(unix)]
fn path() -> &'static str {
    "/tmp"
}

#[cfg(windows)]
fn path() -> &'static str {
    "C:\\tmp"
}
