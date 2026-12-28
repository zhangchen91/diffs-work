# Downloads

The desktop client's disk image, committed so it can be fetched without a
GitHub release:

    https://github.com/zhangchen91/diffs-work/raw/main/downloads/diffs.work-0.1.0-arm64.dmg

macOS 14+ on Apple silicon. Open the image, drag `diffs.work` to Applications,
then launch it:

    open -a "diffs.work" --args ~/work/project

The build is unsigned, so the first launch needs **right-click → Open** (or
`System Settings → Privacy & Security → Open Anyway`). It is built from this
repository by `apps/desktop/build.sh` and `cargo tauri build --bundles dmg`.

A release on GitHub would be the better home for this; committing it keeps the
link working until one exists.
