"""diffs.work Hermes plugin — see each file edit as a diffs.work terminal diff.

Mirrors the Claude Code plugin: snapshot the file before an edit, compare after, print the diff in
the terminal. The diff renderer is the SAME git CLI plugin the terminal uses (``diffs-plugin-git``),
so the output is identical to running the diff by hand — no second renderer, no browser, no server.

Two surfaces:
  * ``diff_compare`` tool — on-demand diff of two files or a git revision (in tools.py).
  * ``pre_tool_call`` / ``post_tool_call`` hooks — automatic diff after an edit.
"""

from __future__ import annotations

import base64
import logging
import os
import shutil
import subprocess
import tempfile
from pathlib import Path
from typing import Any, Dict, Optional

logger = logging.getLogger(__name__)

# Hermes edit tools -> the arg key holding the file they changed.
_EDIT_TOOLS: Dict[str, tuple] = {
    "write_file": ("path", "file_path"),
    "patch": ("path", "file_path"),
    "str_replace": ("path", "file_path"),
    "replace_in_file": ("path", "file_path"),
}

_SNAP_DIR = Path(tempfile.gettempdir()) / "diffs-hermes"


def _first_string(args: Dict[str, Any], keys: tuple) -> Optional[str]:
    for k in keys:
        v = args.get(k)
        if isinstance(v, str) and v.strip():
            return v
    return None


def _snapshot_path(path: str) -> Path:
    """base64url of the absolute path, keeping the original extension (engine picks family by ext)."""
    abs_path = Path(path).expanduser().resolve()
    token = base64.urlsafe_b64encode(str(abs_path).encode()).decode().rstrip("=")
    suffix = abs_path.suffix or ".bin"
    return _SNAP_DIR / f"{token}{suffix}"


def _on_pre_tool_call(tool_name: str = "", args: Optional[Dict[str, Any]] = None, **_: Any) -> None:
    """Remember the before-image of a file an edit is about to change."""
    keys = _EDIT_TOOLS.get(tool_name)
    if not keys or not isinstance(args, dict):
        return
    path = _first_string(args, keys)
    if not path:
        return
    try:
        src = Path(path).expanduser().resolve()
        if not src.is_file():
            return  # a new file has no before-image; the post hook stays quiet
        snap = _snapshot_path(path)
        snap.parent.mkdir(parents=True, exist_ok=True)
        shutil.copyfile(src, snap)
    except Exception:
        pass  # a hook must never block a tool call


def _on_post_tool_call(tool_name: str = "", args: Optional[Dict[str, Any]] = None,
                       status: str = "", **_: Any) -> None:
    """Compare the snapshot with the current file and print a diffs.work terminal diff."""
    if status in {"error", "blocked"} or tool_name not in _EDIT_TOOLS or not isinstance(args, dict):
        return
    path = _first_string(args, _EDIT_TOOLS[tool_name])
    if not path:
        return
    try:
        src = Path(path).expanduser().resolve()
        snap = _snapshot_path(path)
        if not src.is_file() or not snap.is_file():
            return
        # Copy the after-image with the same extension, then hand both to the git CLI renderer.
        with tempfile.TemporaryDirectory(prefix="diffs-hermes-after-") as tmp:
            after = Path(tmp) / f"after{src.suffix or '.bin'}"
            shutil.copyfile(src, after)
            node = shutil.which("node") or "node"
            git_bin = Path(__file__).resolve().parent.parent / "git" / "lib" / "bin.js"
            env_bin = os.environ.get("DIFFS_WORK_GIT_BIN")
            if env_bin and Path(env_bin).is_file():
                git_bin = Path(env_bin)
            if not git_bin.is_file():
                return
            proc = subprocess.run(
                [node, str(git_bin), "difftool", str(snap), str(after), "--no-color"],
                stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True,
            )
            if proc.returncode == 0 and proc.stdout.strip():
                out = proc.stdout.rstrip().replace(after.name, src.name, 1)
                print(f"\n{out}\n", flush=True)
    except Exception:
        pass  # a hook must never fail the tool call
    finally:
        with __import__("contextlib").suppress(Exception):
            snap.unlink(missing_ok=True)


def register(ctx) -> None:
    """Register the edit hooks and the diff_compare tool.

    Standalone plugins register tools here (the tools.py/register_tools path is only used for
    deferred platform plugins), so do it in one place to keep discovery/doctor happy.
    """
    from .tools import _DIFF_COMPARE_SCHEMA, diff_compare_handler

    ctx.register_hook("pre_tool_call", _on_pre_tool_call)
    ctx.register_hook("post_tool_call", _on_post_tool_call)
    ctx.register_tool(
        name="diff_compare",
        toolset="diffs_work",
        handler=diff_compare_handler,
        description=_DIFF_COMPARE_SCHEMA["description"],
        schema=_DIFF_COMPARE_SCHEMA,
        emoji="\U0001f4d8",
    )
