import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(HERE, "../lib/bin.js");

test("a real Edit shows the comparison: snapshot before, diff after", () => {
  const dir = path.join(tmpdir(), `diffs-plugin-cc-test-${process.pid}`);
  const snapRoot = path.join(tmpdir(), "diffs-claude");
  // Isolate from any real Claude snapshots this machine has.
  mkdirSync(dir, { recursive: true });
  const file = path.join(dir, "app.ts");
  const payload = JSON.stringify({
    cwd: dir,
    tool_name: "Edit",
    tool_input: { file_path: file },
  });

  try {
    writeFileSync(file, "export const n = 1;\n");
    execFileSync(BIN, ["hook:claude-pre"], { input: payload, encoding: "utf8" });
    writeFileSync(file, "export const n = 2;\n");
    const out = execFileSync(BIN, ["hook:claude-post"], { input: payload, encoding: "utf8" });
    const plain = out.replace(/\x1b\[[0-9;]*m/g, "");
    assert.match(plain, /\+1\/-1/);
    // In plain (no-colour) mode the changed token is bracketed as `[+2+]`, so the new value is
    // asserted on the `+` row rather than as the literal source line.
    // The terminal now uses the same character-level inline diff as the website's single column:
    // unchanged text stays, `1` is painted red and `2` green on the SAME row. Stripping ANSI
    // leaves `12`, so assert the row plus the two background colours in the raw output.
    assert.match(plain, /export const n = 12;/);
    assert.match(out, /\x1b\[41;97m1\x1b\[0m/);
    assert.match(out, /\x1b\[42;30m2\x1b\[0m/);
    assert.doesNotMatch(plain, /diffs-claude/); // real path, not temp snapshot
  } finally {
    // Remove only the snapshot this test made (base64url of the absolute path + .ts).
    const snap = path.join(snapRoot, `${Buffer.from(file).toString("base64url")}.ts`);
    rmSync(snap, { force: true });
    rmSync(`${snap}.after.ts`, { force: true });
    rmSync(dir, { recursive: true, force: true });
  }
});
