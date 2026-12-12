import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(HERE, "../lib/bin.js");

test("manifest declares claude-code and the hook commands", () => {
  const m = JSON.parse(execFileSync(BIN, ["manifest"], { encoding: "utf8" }));
  assert.equal(m.host, "claude-code");
  assert.ok(m.commands.includes("hook:claude-pre"));
  assert.ok(m.commands.includes("hook:claude-post"));
  assert.ok(m.commands.includes("mcp"));
});

test("config emits Pre/PostToolUse hooks and the MCP registration", () => {
  const out = execFileSync(BIN, ["config"], { encoding: "utf8" });
  assert.match(out, /PreToolUse/);
  assert.match(out, /PostToolUse/);
  assert.match(out, /hook:claude-pre/);
  assert.match(out, /hook:claude-post/);
  assert.match(out, /claude mcp add diffs/);
  assert.match(out, /diff_compare/);
});

test("a hook payload with no matching tool exits silently with no output", () => {
  const input = JSON.stringify({ tool_name: "Read", tool_input: { file_path: "/tmp/x.ts" } });
  const out = execFileSync(BIN, ["hook:claude-post"], { input, encoding: "utf8" });
  assert.equal(out.trim(), "");
});
