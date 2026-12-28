---
name: diffs-work
description: Use when asked to show what changed between two files or revisions, verify an edit, or produce a diff as evidence before claiming work is done. Renders a local-first semantic diff (code, Markdown, Word, Excel, PPT, PDF) via the diff_compare MCP tool or the diffs CLI — never uploads files.
version: 0.2.0
---

# diffs.work — show the diff, don't describe it

A summary is not evidence. When a user asks "what changed?", "verify this edit", or before you
claim a change is correct, produce the actual diff with the `diff_compare` tool. It uses the same
local-first engine as diffs.work: hunks, line numbers, added/removed/modified/moved counts,
word-level highlights, and binary-family pointers — nothing is uploaded.

## When to use

- "show me the diff" / "what did I change?" / "verify this edit"
- reviewing your own edits before saying "done"
- comparing a file against a git revision (`HEAD~1`, a commit SHA)

## How

Prefer the `diff_compare` MCP tool (provided by this plugin):

- `diff_compare({ old: "/path/before.ts", new: "/path/after.ts" })` — two files.
- `diff_compare({ git_ref: "HEAD~1", new: "src/foo.ts", cwd: "/repo" })` — revision vs working tree.
- `diff_compare({ ..., format: "json" })` — return `diffs.work/portable@1` for precise parsing.

If the tool is unavailable, use the CLI: `node <repo>/apps/cli/lib/bin.js diff <old> <new>`.

## Interpret the result

- Four counts: added / removed / modified / moved. A "move" is a relocation, not a delete+add.
- Word-level segments (`ins`/`del`/`same`) show exactly which characters changed inside a line.
- Binary families (docx/xlsx/pptx/pdf) return a family summary and part-level changes, not raw bytes.
- If counts are all zero but content differs, the file may be in a family this engine can't parse
  (e.g. legacy `.doc`); say so plainly rather than inventing a diff.

## Editing files

After each `Edit`/`Write`/`MultiEdit`, this plugin's hooks print a diffs.work terminal diff of the
change automatically. That output is the same contract as the tool — you can rely on it as evidence.
