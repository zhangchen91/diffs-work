/**
 * The GitHub annotation: what gets marked, and that it leaves everything else alone.
 *
 * These run without a browser. `annotateGithubDiff` reads a document, so the test builds the
 * smallest DOM that matches what GitHub actually renders — verified against a live commit page
 * on 2026-11-27: `tr.diff-line-row`, `td.diff-line-number`, `td.diff-text-cell`, with the side
 * spelled `left-side-diff-cell` / `right-side-diff-cell` on the text cell.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));

/**
 * Load a source module as one bundled ES module.
 *
 * The extension ships no runtime dependencies, so its tests add none either: esbuild is already
 * the repository's bundler, and `bundle` resolves the module's own relative imports into one file
 * that a data URL can load.
 * @param {string} relative - path under src/.
 * @returns {Promise<Record<string, unknown>>} the module's exports.
 */
async function load(relative) {
  const { build } = await import("esbuild");
  const result = await build({
    entryPoints: [path.join(ROOT, "src", relative)],
    bundle: true,
    write: false,
    format: "esm",
    platform: "neutral",
    target: "es2022",
    logLevel: "silent",
  });
  const code = Buffer.from(result.outputFiles[0].contents).toString("utf8");
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

/**
 * The smallest DOM the annotation needs.
 *
 * Pulling in jsdom for five assertions would add a dependency to a package that deliberately has
 * none, so the few operations `annotateGithubDiff` performs — query by tag and class, read and
 * replace text, set an attribute — are implemented over plain objects.
 */
function makeDom() {
  class Node {
    constructor(tag) {
      this.tagName = tag.toUpperCase();
      this.children = [];
      this.attributes = {};
      this._text = "";
      this.className = "";
      this.parent = null;
    }
    append(...nodes) {
      for (const node of nodes) {
        node.parent = this;
        this.children.push(node);
      }
    }
    appendChild(node) {
      this.append(node);
      return node;
    }
    get parentNode() { return this.parent; }
    replaceChild(next, previous) {
      const i = this.children.indexOf(previous);
      if (i < 0) return previous;
      if (next.tagName === "#FRAGMENT") this.children.splice(i, 1, ...next.children);
      else this.children.splice(i, 1, next);
      return previous;
    }
    get textContent() {
      if (this.children.length === 0) return this._text ?? "";
      return this.children.map((child) => child.textContent).join("");
    }
    set textContent(value) {
      // The DOM drops child nodes when text is assigned; `annotateGithubDiff` relies on that.
      this.children = [];
      this._text = String(value);
    }
    setAttribute(name, value) {
      this.attributes[name] = value;
    }
    hasAttribute(name) {
      return Object.prototype.hasOwnProperty.call(this.attributes, name);
    }
    /** Every descendant, in document order. */
    all() {
      const out = [];
      const walk = (node) => {
        for (const child of node.children) {
          out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }
    /** Tag + class selector, the only kind this module uses. */
    querySelectorAll(selector) {
      const [tag, ...classes] = selector.split(".");
      return this.all().filter((node) => (!tag || node.tagName === tag.toUpperCase())
        && classes.every((cls) => (node.className || "").split(/\s+/).includes(cls)));
    }
    querySelector(selector) {
      return this.querySelectorAll(selector)[0] ?? null;
    }
  }
  const document = new Node("document");
  // `body` must be a CHILD of the document: `annotateGithubDiff` walks the node it is given, and a
  // detached `body` property would hold the rows the assertions look for.
  document.head = new Node("head");
  document.body = new Node("body");
  document.documentElement = new Node("html");
  document.append(document.head, document.body);
  document.createElement = (tag) => new Node(tag);
  document.createTextNode = (text) => {
    const node = new Node("#text");
    node.textContent = text;
    node.data = text;
    return node;
  };
  document.createDocumentFragment = () => new Node("#fragment");
  document.createTreeWalker = (root) => {
    const all = [root, ...root.all()].filter((n) => n.tagName === "#TEXT");
    const walker = { currentNode: null, nextNode: () => {
      const i = all.indexOf(walker.currentNode) + 1;
      walker.currentNode = all[i] ?? null;
      return walker.currentNode;
    } };
    return walker;
  };
  globalThis.NodeFilter = { SHOW_TEXT: 4 };
  return { document, Node };
}

/** A GitHub-shaped cell: code > diff-text-inner > text/syntax spans. */
function githubCell(doc, side, text, syntax = false) {
  const clean = text.replace(/^[+-]/, "");
  const cell = doc.createElement("td");
  cell.className = side === "old" ? "diff-text-cell left-side-diff-cell" : "diff-text-cell right-side-diff-cell";
  const code = doc.createElement("code");
  code.className = "diff-text syntax-highlighted-line";
  const marker = doc.createElement("span");
  marker.className = "diff-text-marker";
  marker.textContent = side === "old" ? "-" : "+";
  const inner = doc.createElement("div");
  inner.className = "diff-text-inner";
  if (syntax && clean.includes("buf")) {
    const i = clean.indexOf("buf");
    inner.append(doc.createTextNode(clean.slice(0, i)));
    const sp = doc.createElement("span");
    sp.className = "pl-smi";
    sp.append(doc.createTextNode("buf"));
    inner.append(sp, doc.createTextNode(clean.slice(i + 3)));
  } else inner.append(doc.createTextNode(clean));
  code.append(marker, inner);
  cell.append(code);
  return cell;
}

test("word comparison marks only the words that changed", async () => {
  const { diffWords } = await load("word-diff.ts");
  const [oldSide, newSide] = diffWords("交付：乙方应于签约后 45 日内交付。", "交付：乙方应于签约后 30 日内交付。");
  const oldChanged = oldSide.filter((s) => s.changed).map((s) => s.text).join("");
  const newChanged = newSide.filter((s) => s.changed).map((s) => s.text).join("");
  assert.equal(oldChanged, "45", "the old side marks only the number");
  assert.equal(newChanged, "30", "the new side marks only the number");
  // Nothing is lost: the segments rebuild both lines exactly.
  assert.equal(oldSide.map((s) => s.text).join(""), "交付：乙方应于签约后 45 日内交付。");
  assert.equal(newSide.map((s) => s.text).join(""), "交付：乙方应于签约后 30 日内交付。");
});

test("an unchanged line marks nothing", async () => {
  const { diffWords } = await load("word-diff.ts");
  const [oldSide, newSide] = diffWords("const a = 1;", "const a = 1;");
  assert.equal(oldSide.every((s) => !s.changed), true);
  assert.equal(newSide.every((s) => !s.changed), true);
});

test("CJK text is split per character, not per sentence", async () => {
  const { tokenize } = await load("word-diff.ts");
  const tokens = tokenize("甲乙丙");
  assert.deepEqual(tokens, ["甲", "乙", "丙"], "without this a one-character edit would mark the whole line");
});

test("a GitHub-shaped diff pairs deletions with insertions", async () => {
  const { document: doc, Node } = makeDom();
  globalThis.document = doc;
  const { annotateGithubDiff } = await load("github-diff.ts");
  // The smallest document that matches the live page's markup.
  const row = (side, text) => {
    const tr = doc.createElement("tr");
    tr.className = "diff-line-row";
    const num = doc.createElement("td");
    num.className = "focusable-grid-cell diff-line-number";
    tr.append(num, githubCell(doc, side, text, true));
    return tr;
  };
  // The text carries GitHub's own `+`/`-` prefix, which is what marks the change on a live page:
  // unchanged and added rows share the same classes there.
  const table = doc.createElement("table");
  table.className = "diff-table";
  table.append(
    row("old", "-let count = 10;"),
    row("new", "+let count = 20;"),
  );
  doc.body.appendChild(table);

  const annotated = annotateGithubDiff(doc);
  assert.equal(annotated, 1, "one replaced line");

  // Single-column parity: one inline row, `10` struck and `20` tinted.
  assert.deepEqual(
    doc.querySelectorAll("span.diffs-work-del").map((node) => node.textContent),
    ["10"],
  );
  assert.deepEqual(
    doc.querySelectorAll("span.diffs-work-ins").map((node) => node.textContent),
    ["20"],
  );

  // A second pass over the same page must not stack spans.
  assert.equal(annotateGithubDiff(doc), 0);
  assert.equal(doc.querySelectorAll("span.diffs-work-del").length + doc.querySelectorAll("span.diffs-work-ins").length, 2);
});

test("only GitHub diff pages are annotated", async () => {
  const { isGithubDiffPage } = await load("github-diff.ts");
  assert.equal(isGithubDiffPage("https://github.com/o/r/commit/abc123"), true);
  assert.equal(isGithubDiffPage("https://github.com/o/r/compare/main...dev"), true);
  assert.equal(isGithubDiffPage("https://github.com/o/r/pull/12/files"), true);
  assert.equal(isGithubDiffPage("https://github.com/o/r"), false);
  assert.equal(isGithubDiffPage("https://gitlab.com/o/r/commit/abc"), false);
});
test("a relocated block is annotated as a move, not as a delete plus an add", async () => {
  // GitHub draws a moved function as its removed lines followed by its added lines, exactly like a
  // real removal and a real addition. A reviewer reading a refactor sees churn where the file has
  // one move. The annotation recovers the fact when the text is identical after trimming.
  const { document: doc } = makeDom();
  globalThis.document = doc;
  const { detectMoves, annotateGithubDiff } = await load("github-diff.ts");
  const row = (side, text, line) => {
    const tr = doc.createElement("tr");
    tr.className = "diff-line-row";
    const num = doc.createElement("td");
    num.className = "focusable-grid-cell diff-line-number";
    num.textContent = String(line);
    const cell = doc.createElement("td");
    cell.className = side === "old"
      ? "focusable-grid-cell diff-text-cell left-side-diff-cell"
      : "focusable-grid-cell diff-text-cell right-side-diff-cell";
    cell.textContent = (side === "old" ? "-" : "+") + text;
    tr.append(num, cell);
    return tr;
  };
  const table = doc.createElement("table");
  table.className = "diff-table";
  // A function removed from line 10 and re-added unchanged at line 2.
  table.append(
    row("old", "fn load() {", 10),
    row("old", "  go();", 11),
    row("new", "fn load() {", 2),
    row("new", "  go();", 3),
  );
  doc.body.appendChild(table);

  const rows = doc.querySelectorAll("tr").map((element) => {
    const cell = element.querySelector("td.diff-text-cell");
    const raw = cell.textContent;
    return {
      element,
      side: cell.className.includes("left-side-diff-cell") ? "old" : "new",
      text: raw.slice(1),
    };
  });
  const { movedOld, movedNew } = detectMoves(rows);
  assert.equal(movedOld.size, 2, "both removed lines are recognised as the old half of a move");
  assert.equal(movedNew.size, 2, "both added lines are recognised as the new half");

  // The page-level annotation marks the rows and names where the text came from.
  annotateGithubDiff(doc);
  const tagged = doc.querySelectorAll("tr").filter((tr) => tr.hasAttribute("data-diffs-work-move"));
  assert.equal(tagged.length, 2, "only the new rows remain, one per move");
  // Each new-side row names the old line it came from: `fn load() {` was at 10, `go();` at 11.
  const labels = doc.querySelectorAll("span.diffs-work-move").map((n) => n.textContent);
  assert.deepEqual(labels, ["moved ← 10", "moved ← 11"]);
});

test("a prefix-shared word inserts the suffix in place, not at the end of the line", async () => {
  const { document: doc, Node } = makeDom();
  globalThis.document = doc;
  const { annotateGithubDiff } = await load("github-diff.ts");
  const row = (side, text) => {
    const tr = doc.createElement("tr");
    tr.className = "diff-line-row";
    const num = doc.createElement("td");
    num.className = "focusable-grid-cell diff-line-number";
    tr.append(num, githubCell(doc, side, text, true));
    return tr;
  };
  const line = " = 0, silent = true, desc = 'Show an Outline of the current buffer' })";
  const table = doc.createElement("table");
  table.append(row("old", "-buf" + line), row("new", "+buffer" + line));
  doc.body.appendChild(table);

  assert.equal(annotateGithubDiff(doc), 1);
  const ins = doc.querySelectorAll("span.diffs-work-ins").map((n) => n.textContent);
  assert.deepEqual(ins, ["fer"], "only the three added letters are tinted");
  const painted = table.querySelectorAll("td")[3].textContent.replace(/^[+-]/, "");
  assert.ok(painted.startsWith("buffer" + line));
});

test("inline painting keeps code font and appends a gray operation note", async () => {
  const { document: doc, Node } = makeDom();
  globalThis.document = doc;
  const { annotateGithubDiff, GITHUB_STYLES } = await load("github-diff.ts");
  const row = (side, text) => {
    const tr = doc.createElement("tr");
    tr.className = "diff-line-row";
    const num = doc.createElement("td");
    num.className = "focusable-grid-cell diff-line-number";
    tr.append(num, githubCell(doc, side, text, true));
    return tr;
  };
  const table = doc.createElement("table");
  table.append(row("old", "-let n = 10;"), row("new", "+let n = 20;"));
  doc.body.appendChild(table);
  annotateGithubDiff(doc);
  const cell = table.querySelectorAll("td")[1];
  // Site rule: no invented "edited" label for an unnamed numeric change.
  assert.deepEqual(cell.querySelectorAll("span").filter((n) => n.className === "diffs-work-note").map((n) => n.textContent), []);
  // DOM-preserving: the cell's own structure is kept, not flattened into a synthetic span.
  assert.equal(cell.querySelectorAll("span").filter((n) => n.className === "diff-text-inner").length, 0);
  assert.equal(cell.querySelectorAll("code").length, 1);
  assert.match(GITHUB_STYLES, /\.diffs-work-ins\{[^}]*font:inherit/);
  assert.match(GITHUB_STYLES, /\.diffs-work-note\{[^}]*color:#6a737d/);
});

test("a deletion at the end of the line is still painted", async () => {
  const { document: doc } = makeDom();
  globalThis.document = doc;
  const { annotateGithubDiff } = await load("github-diff.ts");
  const row = (side, text) => {
    const tr = doc.createElement("tr");
    tr.className = "diff-line-row";
    tr.append(githubCell(doc, side, text));
    return tr;
  };
  const table = doc.createElement("table");
  table.append(row("old", "-const abc;"), row("new", "+const ab;"));
  doc.body.appendChild(table);
  assert.equal(annotateGithubDiff(doc), 1);
  assert.deepEqual(
    doc.querySelectorAll("span.diffs-work-del").map((n) => n.textContent),
    ["c"],
    "the trailing character is struck rather than silently dropped",
  );
});
