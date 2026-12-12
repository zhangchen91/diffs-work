#[cfg(windows)]
fn path() -> &'static str {
    "C:\\tmp"
}

#[cfg(unix)]
fn path() -> &'static str {
    "/tmp"
}
