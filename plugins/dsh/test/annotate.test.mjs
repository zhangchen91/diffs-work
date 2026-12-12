/**
 * The review store and the annotate tool.
 *
 * `dsh-diff-approval` keeps a per-workspace pending list on disk and lets the agent write a note on
 * the lines it is explaining. This plugin draws diffs.work's diff instead of that panel's, so the
 * facts around the diff — before/after, keep, revert, a note on a range — still have to be the same
 * facts, or a reader switching between the two plugins would find their work gone.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, readFileSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));

async function load() {
  const { build } = await import("esbuild");
  const result = await build({
    entryPoints: [path.join(HERE, "../src/annotate.ts")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node22",
    logLevel: "silent",
  });
  return import(`data:text/javascript;base64,${Buffer.from(result.outputFiles[0].contents).toString("base64")}`);
}

test("capture records the first version as the baseline and the latest as the result", async () => {
  const m = await load();
  const dir = mkdtempSync(path.join(tmpdir(), "diffs-annotate-"));
  try {
    const file = path.join(dir, "a.ts");
    writeFileSync(file, "const a = 1;\n");
    // The first capture is the baseline; the second must NOT overwrite it, or revert would restore
    // the half-edited file instead of the original.
    await m.capture(dir, "ws", file, "const a = 1;\n");
    await m.capture(dir, "ws", file, "const a = 2;\n");
    const state = await m.readState(dir, "ws");
    assert.equal(state.entries.length, 1);
    assert.equal(state.entries[0].before, "const a = 1;\n");
    assert.equal(state.entries[0].after, "const a = 2;\n");
    assert.equal(state.entries[0].edits, 2);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("keep drops the entry and leaves the file as it is", async () => {
  const m = await load();
  const dir = mkdtempSync(path.join(tmpdir(), "diffs-annotate-"));
  try {
    const file = path.join(dir, "a.ts");
    writeFileSync(file, "new\n");
    await m.capture(dir, "ws", file, "new\n");
    const r = await m.decide(dir, "ws", file, "keep");
    assert.equal(r.ok, true);
    assert.equal((await m.readState(dir, "ws")).entries.length, 0);
    assert.equal(readFileSync(file, "utf8"), "new\n");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("revert restores the baseline", async () => {
  const m = await load();
  const dir = mkdtempSync(path.join(tmpdir(), "diffs-annotate-"));
  try {
    const file = path.join(dir, "a.ts");
    writeFileSync(file, "old\n");
    await m.capture(dir, "ws", file, "old\n");
    writeFileSync(file, "new\n");
    await m.capture(dir, "ws", file, "new\n");
    const r = await m.decide(dir, "ws", file, "revert");
    assert.equal(r.ok, true);
    assert.equal(readFileSync(file, "utf8"), "old\n", "the original content is back");
    assert.equal((await m.readState(dir, "ws")).entries.length, 0);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("reverting a created file removes it", async () => {
  const m = await load();
  const dir = mkdtempSync(path.join(tmpdir(), "diffs-annotate-"));
  try {
    const file = path.join(dir, "created.ts");
    // A creation has no earlier version: the store says so with `null`, and revert deletes.
    await m.capture(dir, "ws", file, "x\n", null);
    writeFileSync(file, "x\n");
    const r = await m.decide(dir, "ws", file, "revert");
    assert.equal(r.ok, true);
    assert.equal(existsSync(file), false, "the created file is gone");
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("the tool definition names the keys a model passes", async () => {
  const m = await load();
  const def = m.annotateToolDefinition(async () => "ok");
  assert.equal(def.name, "diff_annotate");
  assert.ok(String(def.description).length > 20, "the description carries the routing sentence");
  const params = def.parameters;
  assert.deepEqual(params.required, ["path", "startLine", "note"]);
  assert.ok(params.properties.endLine, "a range is expressible");
});