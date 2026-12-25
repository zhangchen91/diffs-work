/**
 * Hermes plugin contract tests — run with `node --test plugins/hermes/test/*.test.mjs`.
 * These don't need a running Hermes; they check the manifest, that the tool/hook surface is
 * declared, and that the tool handler produces output byte-identical to the git CLI plugin.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const PLUGIN = path.join(ROOT, 'plugins/hermes');
const GIT_BIN = path.join(ROOT, 'plugins/git/lib/bin.js');

test('manifest declares the tool and the edit hooks', () => {
  const m = readFileSync(path.join(PLUGIN, 'plugin.yaml'), 'utf8');
  assert.match(m, /name: diffs-work/);
  assert.match(m, /provides_tools:\s*\n\s*- diff_compare/);
  assert.match(m, /provides_hooks:/);
  assert.match(m, /- pre_tool_call/);
  assert.match(m, /- post_tool_call/);
});

test('tools.py registers diff_compare against the diffs_work toolset', () => {
  const src = readFileSync(path.join(PLUGIN, 'tools.py'), 'utf8');
  assert.match(src, /name="diff_compare"/);
  assert.match(src, /toolset="diffs_work"/);
  assert.match(src, /difftool/);
  assert.match(src, /bin\.js/); // reuses the git CLI renderer
});

test('tool output is byte-identical to the git CLI plugin (aligned effect)', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dsw-hermes-test-'));
  try {
    const oldF = path.join(dir, 'a.txt');
    const newF = path.join(dir, 'b.txt');
    writeFileSync(oldF, 'alpha\nbeta\n');
    writeFileSync(newF, 'alpha\nBETA\n');
    const cli = execFileSync('node', [GIT_BIN, 'difftool', oldF, newF, '--no-color'], { encoding: 'utf8' });
    const tool = execFileSync('python3', ['-c',
      `import sys; sys.path.insert(0, ${JSON.stringify(PLUGIN)});\n` +
      `from tools import diff_compare_handler;\n` +
      `sys.stdout.write(diff_compare_handler({"old": ${JSON.stringify(oldF)}, "new": ${JSON.stringify(newF)}, "color": "never"}))`,
    ], { encoding: 'utf8' });
    assert.equal(tool, cli, 'Hermes tool output must equal `diffs-plugin-git difftool` output');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('JSON mode returns portable@1', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dsw-hermes-test-'));
  try {
    const oldF = path.join(dir, 'a.txt');
    const newF = path.join(dir, 'b.txt');
    writeFileSync(oldF, 'a\n');
    writeFileSync(newF, 'b\n');
    const out = execFileSync('python3', ['-c',
      `import sys,json; sys.path.insert(0, ${JSON.stringify(PLUGIN)});\n` +
      `from tools import diff_compare_handler;\n` +
      `d=json.loads(diff_compare_handler({"old": ${JSON.stringify(oldF)}, "new": ${JSON.stringify(newF)}, "format": "json"}));\n` +
      `print(d["schema"], len(d["hunks"]))`,
    ], { encoding: 'utf8' });
    assert.match(out, /diffs\.work\/portable@1 1/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
