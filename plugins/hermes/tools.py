"""diffs.work tool for Hermes: render a diff with the exact same terminal renderer as the git CLI plugin.

The Hermes tool does NOT reimplement diffing. It shells out to ``diffs-plugin-git difftool`` from
this repository, which calls the same ``compareFiles`` contract and ``formatForTerminal`` renderer
the website / git plugin / CLI use. That is what makes the output identical to "the terminal diff".

Result is a plain string (Hermes tool results are strings), so the agent sees the coloured,
move-aware, word-level diff inline. ``format=json`` returns the portable@1 object instead.
"""

from __future__ import annotations

import json
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any

# Where the git CLI plugin bin lives. Default to the checked-out repo, overridable by env or config.
_DEFAULT_BIN = Path(__file__).resolve().parent.parent / "git" / "lib" / "bin.js"


def _bin_path(args: dict[str, Any] | None = None) -> Path:
    candidates = []
    env = os.environ.get("DIFFS_WORK_GIT_BIN")
    if env:
        candidates.append(Path(env).expanduser())
    cfg = (args or {}).get("bin")
    if isinstance(cfg, str) and cfg.strip():
        candidates.append(Path(cfg).expanduser())
    candidates.append(_DEFAULT_BIN)
    for c in candidates:
        if c.is_file():
            return c
    return candidates[-1]


def _node() -> str:
    return shutil.which("node") or "node"


def _git_text(old: str, new: str, ref: str | None, cwd: str | None, bin_path: Path) -> str:
    """Materialise a (git revision -> working tree) pair and render it, using git's own blobs."""
    if not ref:
        raise ValueError("git_ref requires a git revision (e.g. HEAD~1)")
    workdir = cwd or os.getcwd()
    with tempfile.TemporaryDirectory(prefix="diffs-work-hermes-") as tmp:
        old_file = Path(tmp) / "old"
        # `git show <ref>:<path>` gives the old side; a path absent in that ref means "added".
        proc = subprocess.run(
            ["git", "show", f"{ref}:{new}"],
            cwd=workdir, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
        )
        if proc.returncode != 0:
            # Treat as an added file: empty old side, like the git plugin's /dev/null handling.
            old_file.write_text("", encoding="utf-8")
        else:
            old_file.write_text(proc.stdout, encoding="utf-8")
        return _render(str(old_file), new, label=new, bin_path=bin_path)


def _render(old: str, new: str, label: str | None, bin_path: Path,
            fmt: str = "text", context: int | None = None, color: str | None = None) -> str:
    cmd = [_node(), str(bin_path), "difftool", old, new]
    if fmt == "json":
        cmd.append("--json")
    else:
        # hermes tool results are read as text; ANSI colour is unnecessary and noisy in the agent
        # transcript, so default to no colour. Callers can ask for it explicitly.
        cmd.append("--color" if color == "always" else "--no-color")
    if context is not None:
        cmd += ["--context", str(int(context))]
    proc = subprocess.run(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if proc.returncode != 0:
        raise RuntimeError(proc.stderr.strip() or f"renderer exited {proc.returncode}")
    out = proc.stdout
    if label and fmt != "json":
        # The git plugin already prints a basename heading; replace it with the caller's label so
        # the agent sees the real repo path (same convention as the git plugin's external mode).
        out = out.replace(Path(new).name, label, 1)
    # Preserve the renderer's exact output (including its trailing newline) so the agent sees the
    # byte-for-byte same diff as the git CLI plugin.
    return out.rstrip("\n") + "\n"


def diff_compare_handler(args: dict[str, Any], **_: Any) -> str:
    """Render a diffs.work terminal diff for two files or a git revision."""
    try:
        old = args.get("old")
        new = args.get("new")
        ref = args.get("git_ref")
        fmt = "json" if args.get("format") == "json" else "text"
        bin_path = _bin_path(args)
        if not bin_path.is_file():
            raise FileNotFoundError(f"diffs.work git plugin bin not found at {bin_path}")
        if ref:
            if not new:
                raise ValueError("git_ref needs `new` (the path to compare at that revision)")
            out = _git_text(str(old or ""), str(new), str(ref), args.get("cwd"), bin_path)
        else:
            if not old or not new:
                raise ValueError("provide `old` and `new` paths, or `git_ref` + `new`")
            for p in (old, new):
                if p != "/dev/null" and not Path(p).expanduser().exists():
                    raise FileNotFoundError(f"no such file: {p}")
            out = _render(str(Path(old).expanduser()), str(Path(new).expanduser()),
                          args.get("label"), bin_path, fmt=fmt,
                          context=args.get("context"), color=args.get("color"))
        return out
    except Exception as exc:  # a tool result must never raise into the agent loop
        return json.dumps({"ok": False, "error": f"{type(exc).__name__}: {exc}"}, ensure_ascii=False)


_DIFF_COMPARE_SCHEMA = {
    "name": "diff_compare",
    "description": (
        "Compare two files (or a git revision against the working tree) and render a diffs.work "
        "terminal diff: semantic hunks, word-level highlights, move hints, four-way counts. Same "
        "output as the git CLI plugin. No browser, no upload. Binary families return a pointer."
    ),
    "parameters": {
        "type": "object",
        "properties": {
            "old": {"type": "string", "description": "Old file path. Omit with git_ref."},
            "new": {"type": "string", "description": "New file path (or path to compare at git_ref)."},
            "git_ref": {"type": "string", "description": "Optional git revision for the old side (e.g. HEAD~1)."},
            "cwd": {"type": "string", "description": "Working dir for git_ref. Defaults to the agent cwd."},
            "label": {"type": "string", "description": "Display name for the diff heading."},
            "format": {"type": "string", "enum": ["text", "json"], "description": "text (default) or portable@1 json."},
            "context": {"type": "integer", "description": "Context lines per hunk."},
            "color": {"type": "string", "enum": ["always", "never"], "description": "ANSI colour (default never)."},
            "bin": {"type": "string", "description": "Override path to diffs-plugin-git lib/bin.js."},
        },
        "additionalProperties": False,
    },
}


def register_tools(ctx) -> None:
    """Register the diffs.work diff tool in the ``diffs_work`` toolset."""
    ctx.register_tool(
        name="diff_compare",
        toolset="diffs_work",
        handler=diff_compare_handler,
        description=_DIFF_COMPARE_SCHEMA["description"],
        schema=_DIFF_COMPARE_SCHEMA,
        emoji="\U0001f4d8",  # notebook
    )
