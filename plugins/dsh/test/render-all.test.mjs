import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile, mkdtemp, rm } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from 'esbuild';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

const ROOT = path.resolve(fileURLToPath(new URL('..', import.meta.url)));
const ENTRY = path.join(ROOT, 'src/client/website-diff.tsx');
const FIXTURE = path.join(ROOT, 'test/fixtures/all-cases.json');
// Stub lucide-react: these assertions check structure (data-testids), not icons. diff-ui's lucide
// resolves against React 19 while this test renders with the plugin's React 18, so real icons are
// React-19 elements that React 18 rejects as children. Stubbing sidesteps that version skew.
const LUCIDE_STUB = path.join(ROOT, 'test/fixtures/lucide-stub.ts');
const lucideStubPlugin = {
  name: 'lucide-stub',
  setup(b) { b.onResolve({ filter: /^lucide-react$/ }, () => ({ path: LUCIDE_STUB })); },
};

/** Build the panel's website renderer once, then render every case through it. */
async function buildRenderer(options = {}) {
  const dir = await mkdtemp(path.join(ROOT, 'test/.render-'));
  const outfile = path.join(dir, 'website-diff.mjs');
  await build({
    stdin: {
      contents: `export { WebsiteDiffView } from ${JSON.stringify(ENTRY)};`,
      resolveDir: ROOT,
      loader: 'tsx',
    },
    outfile,
    bundle: true,
    platform: 'node',
    format: 'esm',
    jsx: 'automatic',
    external: ['react', 'react/jsx-runtime', 'react-dom'],
    plugins: [lucideStubPlugin, ...(options.plugins ?? [])],
    logLevel: 'silent',
  });
  return { dir, module: await import(pathToFileURL(outfile).href) };
}

test('all 42 sandbox cases render in both website views', async () => {
  const cases = JSON.parse(await readFile(FIXTURE, 'utf8'));
  assert.equal(cases.length, 42);
  const { dir, module } = await buildRenderer();
  try {
    const { WebsiteDiffView } = module;
    let single = 0;
    let split = 0;
    for (const item of cases) {
      for (const twoPane of [false, true]) {
        const html = renderToStaticMarkup(React.createElement(WebsiteDiffView, {
          oldText: item.oldText,
          newText: item.newText,
          file: path.basename(item.path),
          split: twoPane,
        }));
        assert.ok(html.length > 0, `${item.path} (${twoPane ? 'split' : 'single'}) rendered nothing`);
        if (path.basename(item.path).startsWith('03-markdown')) {
          assert.match(html, /data-testid="diffs"/);
        } else if (twoPane) {
          assert.match(html, /data-testid="pierre-split"/);
          split += 1;
        } else {
          assert.match(html, /data-testid="unified-code"/);
          single += 1;
        }
      }
    }
    const markdownCount = cases.filter((c) => path.basename(c.path).startsWith('03-markdown')).length;
    assert.equal(single, cases.length - markdownCount);
    assert.equal(split, cases.length - markdownCount);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('01-code.ts shows inlined / extracted / renamed like the website', async () => {
  const cases = JSON.parse(await readFile(FIXTURE, 'utf8'));
  const item = cases.find((c) => c.path.endsWith('00-golden/01-code.ts'));
  assert.ok(item, 'fixture has 00-golden/01-code.ts');
  const { dir, module } = await buildRenderer();
  try {
    const html = renderToStaticMarkup(React.createElement(module.WebsiteDiffView, {
      oldText: item.oldText,
      newText: item.newText,
      file: '01-code.ts',
      split: true,
    }));
    assert.match(html, /data-testid="pierre-split"/);
    assert.match(html, /inlined/);
    assert.match(html, /extracted/);
    assert.match(html, /renamed/);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('binary family cases render with website family views', async () => {
  const cases = JSON.parse(await readFile(FIXTURE, 'utf8'));
  // style-only XLSX is hidden by the site's own default filter, so it renders no grid.
  const families = cases.filter((c) => c.family && !c.path.includes('04-style-only.xlsx'));
  assert.equal(families.length, 23);
  const { dir, module } = await buildRenderer();
  try {
    for (const item of families) {
      const html = renderToStaticMarkup(React.createElement(module.WebsiteDiffView, {
        oldText: item.oldText,
        newText: item.newText,
        file: path.basename(item.path),
        split: true,
        family: item.family,
        familyData: item.familyData,
      }));
      const testid = item.family === 'xlsx' ? 'xlsx-diff'
        : item.family === 'docx' ? 'docx-view' : 'pptx-deck';
      assert.ok(html.includes(`data-testid="${testid}"`), `${item.path} did not render ${testid}`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('all 8 PDF cases render with the website PdfDiffView', async () => {
  const cases = JSON.parse(await readFile(FIXTURE, 'utf8'));
  const pdfs = cases.filter((c) => c.path.toLowerCase().includes('.pdf'));
  assert.equal(pdfs.length, 8);
  const stub = path.join(ROOT, 'test/fixtures/pdf-stub.ts');
  const stubPlugin = {
    name: 'pdf-stub',
    setup(b) {
      b.onResolve({ filter: /core-pdf\/src\/diff/ }, () => ({ path: stub }));
    },
  };
  const { dir, module } = await buildRenderer({ plugins: [stubPlugin] });
  try {
    for (const item of pdfs) {
      const familyData = {
        kind: 'pdf',
        oldBytes: Buffer.from('pdf').toString('base64'),
        newBytes: Buffer.from('pdf').toString('base64'),
        pdfDiff: { rows: [], added: 0, removed: 0, changed: 0, moved: 0, pages: 1, oldPages: 1, newPages: 1, emptyPages: [], summary: 'stub' },
      };
      const html = renderToStaticMarkup(React.createElement(module.WebsiteDiffView, {
        oldText: item.oldText, newText: item.newText, file: path.basename(item.path),
        split: true, family: 'pdf', familyData,
      }));
      assert.match(html, /data-testid="pdf-diff"/, `${item.path} did not render PdfDiffView`);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('diff bodies are height-contained to prevent overlay of host UI', async () => {
  const cases = JSON.parse(await readFile(FIXTURE, 'utf8'));
  const item = cases.find((c) => c.path.endsWith('00-golden/01-code.ts'));
  const { dir, module } = await buildRenderer();
  try {
    for (const split of [false, true]) {
      const html = renderToStaticMarkup(React.createElement(module.WebsiteDiffView, {
        oldText: item.oldText, newText: item.newText, file: '01-code.ts', split,
      }));
      assert.match(html, /max-height:100%/);
      assert.match(html, /overflow:hidden/);
      assert.match(html, /overflow:auto/);
    }
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});
