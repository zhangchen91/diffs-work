import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const identity = () => ({});
const ReactStub = {
  createElement: identity, createContext: () => ({ Provider: identity }),
  useState: () => [null, () => {}], useEffect: identity, useMemo: (f) => f(),
  useRef: () => ({ current: null }), useCallback: (f) => f, useReducer: () => [null, () => {}],
  useLayoutEffect: identity, useImperativeHandle: identity, memo: (c) => c, forwardRef: (c) => c,
  Component: class {}, Fragment: Symbol('f'), createPortal: identity,
};
const requireStub = (name) => {
  if (name === 'react') return ReactStub;
  if (name === 'react/jsx-runtime') return { jsx: identity, jsxs: identity, Fragment: Symbol('f') };
  if (name === 'react-dom' || name === 'react-dom/client') return { createPortal: identity, createRoot: () => ({ render: identity }) };
  if (name.startsWith('@deepseek-ai/')) return new Proxy({}, { get: () => function () {} });
  return {};
};

test('host bundle carries the review contract and our tool', () => {
  const src = fs.readFileSync(path.join(ROOT, 'lib/index.js'), 'utf8');
  assert.match(src, /name = ["']diff-approval["']/);
  assert.match(src, /function apply\(/);
  assert.match(src, /["']fs["'],\s*["']connection["']/);
  assert.match(src, /diff_compare/);
  assert.match(src, /diff-open/);
  assert.match(src, /diff-last/);
});

test('client bundle is a closure factory that loads against the host module table', () => {
  const code = fs.readFileSync(path.join(ROOT, 'lib/client.js'), 'utf8');
  assert.match(code, /^window\.__ModuleLoader__\.load\(\{ id:/);
  let desc;
  globalThis.window = { __ModuleLoader__: { load: (d) => { desc = d; } } };
  new Function('require', code)(requireStub);
  assert.equal(desc.id, '@diffs/dsh-plugin');
  const exports = desc.factory(requireStub);
  assert.equal(typeof exports.apply, 'function');
  assert.ok(Array.isArray(exports.inject));
  assert.ok(exports.inject.includes('slots'));
});

test('our diff adapter is active in the panel and the multi-format card is registered', () => {
  const panel = fs.readFileSync(path.join(ROOT, 'src/client/PendingPanel.tsx'), 'utf8');
  assert.match(panel, /ourComputeWholeFileDiff as computeWholeFileDiff/);
  assert.match(panel, /ourHighlightWindow as highlightWindow/);
  const cards = fs.readFileSync(path.join(ROOT, 'src/client/diffs-cards.ts'), 'utf8');
  assert.match(cards, /tool\.call\.toolview/);
  assert.match(cards, /docx.*xlsx.*pptx.*pdf/);
});

test('ported review surface keeps the reference capabilities', () => {
  const client = fs.readFileSync(path.join(ROOT, 'lib/client.js'), 'utf8');
  for (const seat of [
    'sidebar.footer.action',
    'conversation.session.header.utilities',
    'sidebar.right.pane.tab',
    'settings.section',
    'tool.call.toolview',
  ]) {
    assert.ok(client.includes(seat), `missing slot: ${seat}`);
  }
  for (const feature of ['keep', 'revert', 'undo', 'redo', 'comment', 'import', 'search', 'split']) {
    assert.ok(client.toLowerCase().includes(feature), `missing feature: ${feature}`);
  }
  const host = fs.readFileSync(path.join(ROOT, 'lib/index.js'), 'utf8');
  for (const rpc of ['keep', 'revert', 'undo', 'import', 'comment', 'vcs', 'font']) {
    assert.ok(host.toLowerCase().includes(rpc), `missing host rpc: ${rpc}`);
  }
});

test('diff_compare card renders every diff family we support', () => {
  const code = fs.readFileSync(path.join(ROOT, 'lib/client.js'), 'utf8');
  let desc;
  globalThis.window = { __ModuleLoader__: { load: (d) => { desc = d; } } };
  new Function('require', code)(requireStub);
  const mod = desc.factory(requireStub);
  const registered = {};
  const slots = {
    register: (cfg, comp) => { registered[cfg.key ?? cfg.id ?? cfg.name] = comp; return () => {}; },
    inject: (_name, cb) => { try { cb(); } catch {} },
    entriesOfSlot: () => [],
  };
  const ctx = {
    slots,
    locale: { register: identity, bind: () => (k) => k },
    get: (n) => n === 'connection' ? { rpc: { call: async () => ({}) }, on: identity } : undefined,
    effect: (f) => { try { f(); } catch {} },
    on: identity,
  };
  try { mod.apply(ctx); } catch { /* optional slots may be absent in a stub host */ }
  assert.equal(typeof registered['diff_compare'], 'function');
  const card = registered['diff_compare'];
  const payload = { openui: 'Card(heading:"x"){Text("y")}', summary: 'changed', added: 1, removed: 0 };
  for (const [name, family] of [
    ['合同.docx', 'docx'], ['报表.xlsx', 'xlsx'], ['演示.pptx', 'pptx'],
    ['合同.pdf', 'pdf'], ['源码.ts', 'code'],
  ]) {
    const props = { ...payload, family, oldLabel: name, newLabel: name, kind: family === 'code' ? 'code' : 'binary' };
    const record = { id: 'c1', name, family, added: 1, removed: 0, payload: props, ...props };
    const element = card({ block: props, content: props, record });
    assert.ok(element, `${family} card rendered nothing`);
  }
});

test('panel renders diffs.work website view by default and hides proxy suffix', () => {
  const client = fs.readFileSync(path.join(ROOT, 'lib/client.js'), 'utf8');
  assert.match(client, /diffs:website-view/);
  const panel = fs.readFileSync(path.join(ROOT, 'src/client/PendingPanel.tsx'), 'utf8');
  assert.match(panel, /WebsiteDiffView/);
  assert.match(panel, /\.diff\\\.txt\$/);
  const website = fs.readFileSync(path.join(ROOT, 'src/client/website-diff.tsx'), 'utf8');
  assert.match(website, /RichHunkView/);
  assert.match(website, /diffText/);
});

test('theme bridge and light-theme overrides are present for readability', () => {
  const client = fs.readFileSync(path.join(ROOT, 'lib/client.js'), 'utf8');
  assert.match(client, /data-ds-dark-theme/);
  assert.match(client, /theme-paper/);
  assert.match(client, /html\.theme-paper \.bg-white/);
  assert.match(client, /html\.theme-paper \.bg-slate-100/);
  assert.match(client, /html\.theme-paper \.select-none\.text-slate-500/);
  assert.match(client, /rgba\(29,58,77,\.08\)/);
});

test('code/markdown cases render through the website DiffPane with kernel semantics', () => {
  const client = fs.readFileSync(path.join(ROOT, 'lib/client.js'), 'utf8');
  assert.match(client, /fd\.sem/);
  assert.ok(client.includes('diff-pane-frame'), 'website DiffPane must be bundled');
});

test('four-way change stats and PDF row counts are wired', () => {
  const panel = fs.readFileSync(path.join(ROOT, 'src/client/PendingPanel.tsx'), 'utf8');
  assert.match(panel, /function statsOf\(/);
  assert.match(panel, /t\('row\.modified'/);
  assert.match(panel, /modified: d\.changed, moved: d\.moved/);
  const locale = fs.readFileSync(path.join(ROOT, 'src/client/locales.ts'), 'utf8');
  assert.match(locale, /'row\.modified'/);
  assert.match(locale, /'row\.moved'/);
  assert.match(locale, /~\{modified\} ↷\{moved\}/);
  const client = fs.readFileSync(path.join(ROOT, 'lib/client.js'), 'utf8');
  assert.ok(client.includes('html.theme-paper .bg-\\\\[\\\\#06b6d4\\\\]\\\\/10'));
});

test('statsOf falls back to line diff for plain text and reads familyData.stats for binaries', () => {
  const panel = fs.readFileSync(path.join(ROOT, 'src/client/PendingPanel.tsx'), 'utf8');
  assert.match(panel, /fd\?\.stats/);
  assert.match(panel, /computeWholeFileDiff\(file\.oldText, file\.newText\)/);
});
