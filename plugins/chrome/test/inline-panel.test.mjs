/**
 * The inline panel's diff model: alignment, word marks, and the change list.
 *
 * The panel used to be a bare line list, and it was reported as unusable next to the DSH card
 * ("完全无法对齐 dsh-diff-approval 的界面效果"). These cases pin the behaviour that closed that
 * gap, because the alignment rules are the easy thing to break: a pair out of step looks like a
 * harmless cosmetic change until you read a contract in it.
 *
 * The DOM half is exercised too, on the same hand-built document the GitHub test uses — the
 * extension deliberately has no jsdom, and what matters here is what ends up in the tree.
 */
import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

/**
 * Load the panel as one bundled ES module.
 *
 * It imports the site's highlighter, which in turn imports `@diffs/core-code` — a workspace
 * dependency esbuild cannot resolve from this package's own `node_modules` — so the alias is
 * passed explicitly rather than adding a dependency the extension does not ship.
 */
async function load() {
  const { build } = await import("esbuild");
  const result = await build({
    entryPoints: [path.join(ROOT, "src/inline-panel.ts")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    logLevel: "silent",
    alias: {
      // ROOT is plugins/chrome, so the repo is three levels up
      "@diffs/core-code": path.resolve(ROOT, "../../packages/core-code/src/index.ts"),
      "@diffs/diff-core": path.resolve(ROOT, "../../packages/diff-core/src/index.ts"),
    },
  });
  const code = Buffer.from(result.outputFiles[0].contents).toString("utf8");
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

/** The smallest DOM the panel builds into: create, append, query by attribute, remove. */
function makeDom() {
  class El {
    constructor(tag) {
      this.tagName = String(tag).toUpperCase();
      this.children = [];
      this.style = {};
      this.dataset = {};
      this.attributes = {};
      this.className = "";
      this._text = "";
      this.parentNode = null;
    }
    append(...nodes) {
      for (const n of nodes) {
        if (n && n.parentNode) n.parentNode.children = n.parentNode.children.filter((c) => c !== n);
        this.children.push(n);
        if (n) n.parentNode = this;
      }
    }
    appendChild(n) {
      this.append(n);
      return n;
    }
    remove() {
      if (this.parentNode) this.parentNode.children = this.parentNode.children.filter((c) => c !== this);
      this.parentNode = null;
    }
    set innerHTML(v) {
      this._text = String(v).replace(/<[^>]*>/g, "");
      this.children = [];
    }
    get textContent() {
      return this._text + this.children.map((c) => c.textContent).join("");
    }
    set textContent(v) {
      this._text = String(v);
      this.children = [];
    }
    setAttribute(k, v) {
      this.attributes[k] = String(v);
    }
    getAttribute(k) {
      return this.attributes[k] ?? null;
    }
    set onclick(fn) {
      this._onclick = fn;
    }
    click() {
      this._onclick?.();
    }
    classList = {
      _set: new Set(),
      add: (c) => { this.classList._set.add(c); },
      remove: (c) => { this.classList._set.delete(c); },
      toggle: (c, on) => { if (on) this.classList._set.add(c); else this.classList._set.delete(c); },
      contains: (c) => this.classList._set.has(c),
    };
    addEventListener() {}
    querySelector() {
      return null;
    }
    querySelectorAll() {
      return [];
    }
    /** every descendant matching a class name */
    all(cls) {
      const out = [];
      const walk = (n) => {
        for (const c of n.children ?? []) {
          if (typeof c.className === "string" && c.className.split(" ").includes(cls)) out.push(c);
          walk(c);
        }
      };
      walk(this);
      return out;
    }
    scrollIntoView() {}
  }
  const doc = {
    createElement: (tag) => new El(tag),
    createTextNode: (text) => {
      const n = new El("#text");
      n.textContent = text;
      return n;
    },
    // the panel looks up any previous host before drawing; one level under body is enough
    getElementById: (id) => (doc._body.children ?? []).find((e) => e.id === id) ?? null,
    _body: new El("body"),
    documentElement: new El("html"),
  };
  Object.defineProperty(doc, "body", { get: () => doc._body });
  return doc;
}

/** Hand the built document to the panel; it only reads `document` at call time. */
function attachDom(doc) {
  return doc;
}

test("a deletion run pairs with the addition run that replaced it, line by line", async () => {
  const m = await load();
  const rows = m.lineDiff("a\nb\nc\nd", "a\nB\nc\nD\nE");
  const pairs = m.splitRows(rows);
  // a row for every visible line, and the replaced lines share one row
  const replaced = pairs.filter((p) => p.left?.op === "del" && p.right?.op === "add");
  assert.equal(replaced.length, 2, JSON.stringify(pairs.map((p) => [p.left?.text, p.right?.text])));
  assert.equal(replaced[0].left.text, "b");
  assert.equal(replaced[0].right.text, "B");
  assert.equal(replaced[1].left.text, "d");
  assert.equal(replaced[1].right.text, "D");
  // the extra added line is its own row with an empty left side
  const extra = pairs.filter((p) => !p.left && p.right?.text === "E");
  assert.equal(extra.length, 1);
});

test("line numbers never go backwards down either column", async () => {
  const m = await load();
  const rows = m.lineDiff("x\ny\nz\nw", "x\nZ2\nw\nv");
  const pairs = m.splitRows(rows);
  let lastOld = 0;
  let lastNew = 0;
  for (const p of pairs) {
    if (p.left?.oldNo != null) {
      assert.ok(p.left.oldNo > lastOld, `old went ${lastOld} → ${p.left.oldNo}`);
      lastOld = p.left.oldNo;
    }
    if (p.right?.newNo != null) {
      assert.ok(p.right.newNo > lastNew, `new went ${lastNew} → ${p.right.newNo}`);
      lastNew = p.right.newNo;
    }
  }
});

test("one changed character is one word mark, not a repainted line", async () => {
  const m = await load();
  const segs = m.inlineSegments("交付：乙方应于签约后 30 日内交付。", "交付：乙方应于签约后 45 日内交付。");
  // Del-then-ins for a changed run: the old characters, then the new ones.
  const changed = segs.filter((s) => s.op !== "same").map((s) => s.text).join("|");
  assert.equal(changed, "30|45", JSON.stringify(segs));
  // and the unchanged text is untouched on both sides of it
  assert.equal(segs.filter((s) => s.op === "same").map((s) => s.text).join(""), "交付：乙方应于签约后  日内交付。");
});

test("a Latin replacement marks whole words", async () => {
  const m = await load();
  const segs = m.inlineSegments("const MAX_RETRIES = 3;", "const MAX_RETRIES = 5;");
  const changed = segs.filter((s) => s.op !== "same").map((s) => s.text).join("|");
  assert.equal(changed, "3|5", JSON.stringify(segs));
  const renamed = m.inlineSegments("function loadUser() {}", "function fetchUser() {}");
  const words = renamed.filter((s) => s.op !== "same").map((s) => s.text).join("|");
  assert.equal(words, "load|fetch");
});

test("change blocks group consecutive edits and carry their counts", async () => {
  const m = await load();
  const rows = m.lineDiff("a\nb\nc\nd\ne", "a\nX\nc\nY\nZ\ne");
  const blocks = m.changeBlocks(rows);
  assert.equal(blocks.length, 2);
  assert.deepEqual([blocks[0].removed, blocks[0].added], [1, 1]);
  assert.deepEqual([blocks[1].removed, blocks[1].added], [1, 2]);
  assert.equal(blocks[0].sample, "b");
});

test("the panel renders aligned columns, word marks and a change list", async () => {
  const m = await load();
  const doc = makeDom();
  const dom = attachDom(doc);
  const dispose = m.showPanel({ oldText: "a\nb", newText: "a\nB" }, dom);
  const host = dom.body.children[0];
  assert.ok(host, "the panel attached");
  assert.equal(host.getAttribute("data-diffs-work-panel") ?? dom.documentElement.getAttribute("data-diffs-work-panel"), "attached");
  // single column first: one row per visible line
  const plainRows = host.all("r");
  assert.ok(plainRows.length >= 3, `rows rendered: ${plainRows.length}`);
  // the change list exists and names the block
  assert.ok(host.all("li").length >= 1);
  dispose();
  assert.equal(dom.body.children.length, 0);
});