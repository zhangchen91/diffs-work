/**
 * Claude Code plugin-package contract tests — `node --test plugins/claude-code/test/*.test.mjs`.
 * Checks the installable plugin/marketplace package shape and that the bundled bin's hooks +
 * MCP entry points work (CLI-verifiable, no running Claude Code required).
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));
const PKG = path.join(ROOT, 'plugins/claude-code/claude-plugin');
const BIN = path.join(PKG, 'lib/bin.js');

function run(args, input) {
  return execFileSync('node', [BIN, ...args], { encoding: 'utf8', input });
}

test('plugin + marketplace manifests are well-formed', () => {
  const p = JSON.parse(readFileSync(path.join(PKG, '.claude-plugin/plugin.json'), 'utf8'));
  assert.equal(p.name, 'diffs-work');
  const m = JSON.parse(readFileSync(path.join(ROOT, '.claude-plugin/marketplace.json'), 'utf8'));
  assert.ok(m.plugins.some((x) => x.name === 'diffs-work'));
  const h = JSON.parse(readFileSync(path.join(PKG, 'hooks/hooks.json'), 'utf8'));
  assert.ok(h.hooks.PreToolUse && h.hooks.PostToolUse);
  assert.ok(JSON.stringify(h).includes('${CLAUDE_PLUGIN_ROOT}'));
  const mcp = JSON.parse(readFileSync(path.join(PKG, '.mcp.json'), 'utf8'));
  assert.ok(mcp.mcpServers['diffs-work']);
});

test('bundled bin lives inside the plugin package and has hook + mcp commands', () => {
  assert.ok(existsSync(BIN));
  const m = JSON.parse(run(['manifest']));
  assert.ok(m.commands.includes('hook:claude-pre'));
  assert.ok(m.commands.includes('hook:claude-post'));
  assert.ok(m.commands.includes('mcp'));
});

test('hooks: snapshot before edit, semantic diff after edit', () => {
  const dir = mkdtempSync(path.join(os.tmpdir(), 'dsw-cc-test-'));
  try {
    const file = path.join(dir, 'note.txt');
    writeFileSync(file, 'alpha\nbeta\n');
    const payload = JSON.stringify({ cwd: dir, tool_name: 'Write', tool_input: { file_path: file, content: 'x' } });
    run(['hook:claude-pre'], payload);
    writeFileSync(file, 'alpha\nBETA\n');
    const out = run(['hook:claude-post'], payload);
    assert.match(out, /note\.txt/);
    assert.match(out, /\+1\/-1/);
    assert.match(out, /BETA/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('MCP entry point responds to initialize', () => {
  const init = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 't', version: '1' } } });
  const out = execFileSync('node', [BIN, 'mcp'], {
    encoding: 'utf8',
    input: `${init}\n`,
    env: { ...process.env, DIFFS_CLI: path.join(ROOT, 'apps/cli/lib/bin.js') },
    stdio: ['pipe', 'pipe', 'ignore'],
  });
  assert.match(out, /"serverInfo"/);
  assert.match(out, /diffs\.work/);
});
