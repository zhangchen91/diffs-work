/**
 * What the views actually draw.
 *
 * Every test in this directory until now covered a pure model — grouping, keys,
 * counts — and none of them rendered a component. A row that is grouped correctly
 * and drawn wrongly passes all of those, which is how a tick that did nothing
 * survived several rounds of green tests.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");

let mod = null;
async function load() {
  if (mod) return mod;
  const { build } = await import("esbuild");
  const r = await build({
    entryPoints: [path.join(ROOT, "packages/diff-ui/src/views/unified-code.tsx")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node22",
    logLevel: "silent",
    // A stylesheet has no output path here.
    loader: { ".css": "empty" },
    external: ["react", "react-dom", "react/jsx-runtime"],
  });
  const { writeFile, mkdir } = await import("node:fs/promises");
  const dir = path.join(ROOT, "packages/diff-ui/node_modules/.cache/diff-ui-render");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, "view.mjs");
  await writeFile(file, r.outputFiles[0].contents);
  // `react` resolves from this file's directory, which is inside the repo.
  mod = await import(`file://${file}?t=${Date.now()}`);
  return mod;
}

const rows = [
  { key: "1:", kind: "delete", line: null, oldLine: 1, text: "gone" },
  { key: ":1", kind: "insert", line: 1, oldLine: null, text: "here" },
  { key: "2:2", kind: "context", line: 2, oldLine: 2, text: "same" },
];

/** Render to HTML without a DOM: the component is a pure function of its props. */
async function html(props) {
  const { UnifiedCodeView } = await load();
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  return renderToStaticMarkup(React.createElement(UnifiedCodeView, props));
}

test("without ticks the row has no tick column", async () => {
  const out = await html({ rows });
  assert.ok(!out.includes("rd-box"), "no box when nothing asked for one");
});

test("with ticks every changed row carries a box", async () => {
  const out = await html({ rows, ticks: { excluded: { removed: new Set(), added: new Set() } } });
  // One block of two rows: one box, on the first.
  assert.equal((out.match(/rd-box/g) ?? []).length, 1, "one box per block");
});

test("a context row gets no box", async () => {
  const out = await html({
    rows: [{ key: "2:2", kind: "context", line: 2, oldLine: 2, text: "same" }],
    ticks: { excluded: { removed: new Set(), added: new Set() } },
  });
  assert.ok(!out.includes("rd-box"), "nothing to tick on an unchanged line");
});

test("the box is filled when its block is in, empty when it is out", async () => {
  const on = await html({ rows, ticks: { excluded: { removed: new Set(), added: new Set() } } });
  assert.ok(on.includes("rd-box on"), "in: filled");
  const off = await html({
    rows,
    ticks: { excluded: { removed: new Set([1]), added: new Set([1]) } },
  });
  assert.ok(off.includes("rd-box off"), "out: empty");
});

test("a half-excluded block shows the dash, not a tick", async () => {
  // `part` is the state that says "some of this is out", and drawing it as `on`
  // is what made a partial tick look like nothing had happened.
  const out = await html({
    rows,
    ticks: { excluded: { removed: new Set([1]), added: new Set() } },
  });
  assert.ok(out.includes("rd-box part"), "part is its own state");
  assert.ok(out.includes("–"), "and it is drawn as a dash");
});

test("a row that is out of the commit is dimmed", async () => {
  const out = await html({
    rows,
    ticks: { excluded: { removed: new Set([1]), added: new Set([1]) } },
  });
  assert.ok(out.includes("saturate-0"), "the row says so, not only the box, and it is desaturated too");
});

test("the line number is printed on the side it belongs to", async () => {
  const out = await html({ rows });
  assert.ok(out.includes(">gone<"), "the removal's text");
  assert.ok(out.includes(">here<"), "the insertion's text");
});

test("the statistic line is one component, rendered the same everywhere", async () => {
  // Both surfaces mount this, so `+17 / −17 · 增9 删9 改4 移3 · 1 处` cannot read
  // one way on the page and another in the client.
  const { build } = await import("esbuild");
  const { writeFile, mkdir } = await import("node:fs/promises");
  const r = await build({
    entryPoints: [path.join(ROOT, "packages/diff-ui/src/views/stat-figures.tsx")],
    bundle: true, write: false, format: "esm", platform: "node", target: "node22",
    logLevel: "silent", external: ["react", "react/jsx-runtime"],
  });
  const dir = path.join(ROOT, "packages/diff-ui/node_modules/.cache/diff-ui-stat");
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, "s.mjs");
  await writeFile(file, r.outputFiles[0].contents);
  const { operationText, StatFigures } = await import(`file://${file}?t=${Date.now()}`);

  // All four operations, in the same order.
  assert.equal(operationText({ inserts: 9, deletes: 9, updates: 4, moves: 3 }), "+9 / -9 / ~4 / ✥3");
  // None at all is a dash, not an empty string.
  assert.equal(operationText({}), "—");
  // Absent counts (a text-only comparison) say so rather than claiming zero.
  assert.equal(operationText(null), "—");

  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const html = renderToStaticMarkup(
    React.createElement(StatFigures, { added: 17, removed: 17, operations: { inserts: 9, deletes: 9, updates: 4, moves: 3 }, blocks: 1 }),
  );
  for (const bit of ["+9", "-9", "~4", "✥3", "1 处"]) {
    assert.ok(html.includes(bit), `${bit} is in the line`);
  }
});

test("an extracted row dims when it is out of the commit, like the others", async () => {
  // The review saw the extracted rows keep their colour while every other kind
  // dimmed. Nothing about `extracted` is special here — it is a changed row with
  // a new-side number — so this fails if it ever becomes special.
  const out = await html({
    rows: [{ key: "5:5", kind: "extracted", line: 5, oldLine: null, text: "function f() {}" }],
    ticks: { excluded: { removed: new Set(), added: new Set([5]) } },
  });
  assert.ok(out.includes("extracted"), "the row is an extracted one");
  assert.ok(out.includes("saturate-0"), "and it dims when excluded");
});

test("an extracted row that opens a block carries its box", async () => {
  // The review clicked an extracted row's box and saw no change. If the row is not
  // the block's first it has no box of its own, and the click lands on whatever
  // row is — this pins that an extracted row can open a block.
  const out = await html({
    rows: [
      { key: "5:5", kind: "extracted", line: 5, oldLine: null, text: "function f() {}" },
      { key: "6:", kind: "delete", line: null, oldLine: 6, text: "gone" },
    ],
    ticks: { excluded: { removed: new Set(), added: new Set() } },
  });
  const boxes = (out.match(/rd-box/g) ?? []).length;
  assert.equal(boxes, 1, "one box for the block");
  // And it sits on the extracted row, which is the block's first.
  const firstRow = out.slice(out.indexOf('data-key="5:5"'), out.indexOf('data-key="6:"'));
  assert.ok(firstRow.includes("rd-box"), "the box is on the extracted row");
});

test("every kind of changed row dims, not just the common ones", async () => {
  // The review saw `extracted` keep its colour. Rather than fixing one kind,
  // this walks all of them: any row that is out of the commit must say so.
  const kinds = ["insert", "delete", "edit", "move", "move-edit", "renamed", "inlined", "extracted"];
  for (const kind of kinds) {
    const out = await html({
      rows: [{ key: "3:3", kind, line: 3, oldLine: 3, text: "line" }],
      ticks: { excluded: { removed: new Set([3]), added: new Set([3]) } },
    });
    assert.ok(out.includes("saturate-0"), `${kind} dims when excluded`);
  }
});

test("each mark carries its own colour", async () => {
  // `+4 / -4 / ~1 / ✥3` in one colour is a sentence; in four it is a shape you
  // read at a glance. The Excel view colours them, and this is the same component.
  const { build } = await import("esbuild");
  const { writeFile, mkdir } = await import("node:fs/promises");
  const r = await build({
    entryPoints: [path.join(ROOT, "packages/diff-ui/src/views/stat-figures.tsx")],
    bundle: true, write: false, format: "esm", platform: "node", target: "node22",
    logLevel: "silent", external: ["react", "react/jsx-runtime"],
  });
  const dir = path.join(ROOT, "packages/diff-ui/node_modules/.cache/diff-ui-tone");
  await mkdir(dir, { recursive: true });
  const f = path.join(dir, "s.mjs");
  await writeFile(f, r.outputFiles[0].contents);
  const { StatFigures } = await import(`file://${f}?t=${Date.now()}`);
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const out = renderToStaticMarkup(
    React.createElement(StatFigures, { added: 4, removed: 4, operations: { inserts: 4, deletes: 4, updates: 1, moves: 3 } }),
  );
  for (const tone of ["text-[#07c480]", "text-[#ff2e3f]", "text-[#f59e0b]", "text-[#a78bfa]"]) {
    assert.ok(out.includes(tone), `${tone} is used`);
  }
  for (const bit of ["+4", "-4", "~1", "✥3"]) assert.ok(out.includes(bit), `${bit} is drawn`);
});

test("the line counts and the operations are both shown", async () => {
  // One without the other reads as a miscount: `+3/-3` for a file whose diff
  // moves seven lines looks wrong until you know it counts operations. The page
  // and the client draw the same two.
  const { build } = await import("esbuild");
  const { writeFile, mkdir } = await import("node:fs/promises");
  const r = await build({
    entryPoints: [path.join(ROOT, "packages/diff-ui/src/views/stat-figures.tsx")],
    bundle: true, write: false, format: "esm", platform: "node", target: "node22",
    logLevel: "silent", external: ["react", "react/jsx-runtime"],
  });
  const dir = path.join(ROOT, "packages/diff-ui/node_modules/.cache/diff-ui-both");
  await mkdir(dir, { recursive: true });
  const f = path.join(dir, "s.mjs");
  await writeFile(f, r.outputFiles[0].contents);
  const { StatFigures } = await import(`file://${f}?t=${Date.now()}`);
  const React = await import("react");
  const { renderToStaticMarkup } = await import("react-dom/server");
  const out = renderToStaticMarkup(
    React.createElement(StatFigures, {
      added: 7,
      removed: 7,
      operations: { inserts: 3, deletes: 3, updates: 2, moves: 1 },
      blocks: 3,
    }),
  );
  // The file's lines…
  assert.ok(out.includes("+7") && out.includes("-7"), "the line counts");
  // …and what it took to get there.
  for (const bit of ["+3", "-3", "~2", "✥1"]) assert.ok(out.includes(bit), `${bit} is drawn`);
  assert.ok(out.includes("3 处"), "and the block count");
});
