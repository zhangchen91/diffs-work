/**
 * Browser half: the module-loader factory must register the four seats, and the
 * result parser must turn a `diff_compare` tool block into the card model.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SRC = path.join(HERE, "../lib/client.js");

/** Load the bundle the way the browser does: a module loader plus a React table. */
function load() {
  let entry = null;
  const registered = [];
  const fakeReact = {
    createElement: (type, props, ...kids) => ({ type, props: props || {}, kids }),
    useState: (v) => [typeof v === "function" ? v() : v, () => {}],
    useMemo: (fn) => fn(),
    useEffect: () => {},
    // `useRef` was missing, and that is what made a hook in a card component look like "the tree
    // cannot be flattened": the call threw, the walker's try/catch swallowed it, and the subtree
    // vanished from the assertions. A ref that keeps its value is enough for a headless render.
    useRef: (initial) => ({ current: initial }),
    useCallback: (fn) => fn,
    useContext: () => undefined,
  };
  // The unit tests below exercise the card's OWN renderer. The site's view draws the body in the
  // real app, and it needs an i18n provider and a DOM; this flag keeps these tests on the renderer
  // they were written for.
  globalThis.__diffsNoSiteView = true;
  globalThis.window = { __ModuleLoader__: { load: (m) => { entry = m; } } };
  globalThis.document = {
    createElement: () => ({ setAttribute() {}, appendChild() {}, removeChild() {} }),
    head: { appendChild() {} },
  };
  // eslint-disable-next-line no-eval
  eval(readFileSync(SRC, "utf8"));
  const mod = entry.factory((name) => {
    if (name === "react") return fakeReact;
    throw new Error("unexpected require: " + name);
  });
  const ctx = {
    effect: (fn) => fn(),
    slots: {
      inject: (name, fn) => {
        fn();
        return () => {};
      },
      register: (opts, component) => {
        registered.push({ ...opts, component });
        return () => {};
      },
    },
  };
  mod.apply(ctx);
  return { mod, registered };
}

test("registers the diff card, the pending list, the footer button and the dock strip", () => {
  const { registered } = load();
  const seats = registered.map((r) => `${r.name}:${r.key || r.id}`);
  assert.ok(seats.includes("tool.call.toolview:diff_compare"), seats.join(", "));
  assert.ok(seats.some((s) => s.startsWith("shell.overlay:")), seats.join(", "));
  assert.ok(seats.some((s) => s.startsWith("sidebar.footer.action:")), seats.join(", "));
  assert.ok(seats.some((s) => s.startsWith("conversation.composer.dock:")), seats.join(", "));
});

test("parses a tool result into name, counts and hunks", () => {
  const { mod } = load();
  const diff = mod.__internals.toDiff({
    callId: "call-1",
    argsRaw: JSON.stringify({ old: "/w/a/parse-v1.ts", new: "/w/a/parse-v2.ts" }),
    content: JSON.stringify({
      name: "parse-v2.ts",
      family: "code",
      added: 3,
      removed: 1,
      summary: "4 lines changed",
      hunks: [{ header: "@@ -1,3 +1,5 @@", lines: [{ op: "add", newLine: 4, text: "level: number;" }] }],
    }),
  });
  assert.equal(diff.name, "parse-v2.ts");
  assert.equal(diff.added, 3);
  assert.equal(diff.removed, 1);
  assert.equal(diff.hunks.length, 1);
  assert.equal(diff.id, "call-1");
});

test("a result without JSON still yields a usable pending card", () => {
  const { mod } = load();
  const diff = mod.__internals.toDiff({ callId: "c2", argsRaw: '{"new":"/w/b.xlsx"}', content: "comparing…" });
  assert.equal(diff.name, "b.xlsx");
  assert.equal(diff.pending, true);
  assert.equal(diff.family, "xlsx");
});

test("records are de-duplicated by call id and capped", () => {
  const { mod } = load();
  const st = mod.__internals.state;
  for (let i = 0; i < 60; i++) {
    const diff = mod.__internals.toDiff({
      callId: "c" + (i % 55),
      argsRaw: '{"new":"/w/f' + i + ".ts\"}",
      content: JSON.stringify({ name: "f" + i + ".ts", added: 1, removed: 0, hunks: [] }),
    });
    const before = st.records.length;
    // the card's effect records; emulate it here because effects do not run
    if (!st.records.some((r) => r.id === diff.id)) st.records.unshift(diff);
    if (st.records.length > 50) st.records.length = 50;
    if (st.records.length === before && st.records.length > 0) {
      // duplicate id: no growth
      assert.ok(st.records.filter((r) => r.id === diff.id).length === 1);
    }
  }
  assert.equal(st.records.length, 50);
});

test("semantic results are drawn as add / del / mod / move, not rows only", () => {
  const { mod } = load();
  const payload = {
    name: "a.ts",
    summary: "1 update",
    added: 2,
    removed: 1,
    updates: 3,
    moves: 1,
    hunks: [
      {
        operation: "update",
        lines: [
          { kind: "upd-del", oldNo: 7, newNo: null, text: "amount: 8000", segments: [{ op: "del", text: "0" }] },
          { kind: "upd-ins", oldNo: null, newNo: 7, text: "amount: 8500", segments: [{ op: "ins", text: "5" }] },
        ],
      },
    ],
  };
  const diff = mod.__internals.toDiff({ callId: "sem-1", argsRaw: '{"new":"/w/a.ts"}', content: JSON.stringify(payload) });
  assert.equal(diff.modified, 3, "updates surface as 改");
  assert.equal(diff.moved, 1, "moves surface as 移");
  const ops = diff.hunks.flatMap((h) => h.lines.map((l) => l.op));
  assert.ok(ops.includes("mod"), ops.join(","));
});

test("AST results become node rows with the column range", () => {
  const { mod } = load();
  const payload = {
    name: "a.ts",
    summary: "1 node change",
    before: { hunks: [] },
    after: { hunks: [{ operation: "update", range: { start_row: 4, start_column: 7, end_row: 4, end_column: 11 }, text: "8500" }] },
  };
  const diff = mod.__internals.toDiff({ callId: "ast-1", argsRaw: '{"new":"/w/a.ts"}', content: JSON.stringify(payload) });
  const row = diff.hunks[0].lines[0];
  assert.equal(row.op, "mod");
  assert.equal(row.oldLine, 5, "1-based row");
  assert.match(row.text, /列 8–11/, row.text);
});

test("a card with hunks renders through Hunks, not the OpenUI table", () => {
  // The desktop card was drawing Card+Text+Table — the OpenUI description of a comparison — and
  // that is what a reader saw next to the website's side-by-side view: a plain table with no line
  // numbers. `Hunks` was already written and already carried both columns; it was simply never
  // reached because `openui` was checked first. This pins the order.
  // Asserted by BEHAVIOUR, not by the shape of the bundle. A regex over the built file pinned the
  // literal expression `diff.hunks && diff.hunks.length ? h(Hunks,` and broke the moment the site's
  // view took the body — which is precisely the change it should have welcomed.
  const { mod } = load();
  const payload = {
    name: "a.ts",
    hunks: [{ header: "@@", lines: [
      { op: "same", oldLine: 1, newLine: 1, text: "const a = 1;" },
      { op: "del", oldLine: 2, newLine: null, text: "const b = 2;" },
      { op: "add", oldLine: null, newLine: 2, text: "const b = 3;" },
    ] }],
  };
  const diff = mod.__internals.toDiff({ callId: "order", content: JSON.stringify(payload) });
  const tree = mod.__internals.render(diff);
  const classes = [];
  (function walk(n) {
    if (!n) return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (typeof n !== "object") return;
    classes.push(String((n.props && n.props.className) || ""));
    let kids = n.kids || [];
    if (typeof n.type === "function") {
      try { const inner = n.type(n.props); kids = inner ? [inner] : []; } catch (e) { return; }
    }
    kids.forEach(walk);
  })(tree);
  const flat = classes.join(" ");
  // A payload with rows draws rows — the line-numbered renderer — not the OpenUI table.
  assert.match(flat, /dsw-2p|dsw-diffs-line/, "hunks draw the row renderer");
  assert.doesNotMatch(flat, /dsw-oui-table/, "the OpenUI table is not what a hunks payload draws");
});

test("side-by-side pairs a deletion with the insertion that replaces it", () => {
  // The card draws two columns now. A deleted row belongs on the left only, an inserted row on the
  // right only, and an unchanged row on both — pairing them wrongly puts a line beside an unrelated
  // one, which reads worse than the unified view it replaced.
  const src = readFileSync(SRC, "utf8");
  assert.match(src, /function buildRows\(/, "the pairing must exist");
  assert.match(src, /pending\.shift\(\)/, "a deletion is paired with the next insertion");
  // per-hunk pairing: the gap marker is what keeps one hunk's deletions away from the next's
  assert.match(src, /gap: true/, "hunks are paired separately");
});

test("counts come from the rows when the payload carries no totals", async () => {
  // `portable@1` puts `added`/`removed` at the top level, but a tool result can arrive as hunks
  // alone. The card read the missing totals and showed `+0 -0` beside six real rows — which is the
  // "两版内容一致" a reader saw under a file that had clearly changed.
  const { mod } = load();
  const payload = {
    name: "x.ts",
    hunks: [{ header: "@@ -1,4 +1,4 @@", lines: [
      { op: "same", oldLine: 1, newLine: 1, text: "a" },
      { op: "del", oldLine: 2, newLine: null, text: "b" },
      { op: "ins", oldLine: null, newLine: 2, text: "c" },
      { op: "same", oldLine: 3, newLine: 3, text: "d" },
    ] }],
  };
  const diff = mod.__internals.toDiff({ callId: "count", content: JSON.stringify(payload) });
  assert.equal(diff.added, 1, "one inserted row");
  assert.equal(diff.removed, 1, "one deleted row");
});

test("the card renders two columns with line numbers and text", () => {
  // The headless render: a tree, not a promise. `+0 -0` beside six real rows would have shown up
  // here before it reached a reader.
  const { mod } = load();
  const payload = {
    name: "card-view.ts",
    hunks: [{ header: "@@ -1,3 +1,3 @@", lines: [
      { op: "same", oldLine: 1, newLine: 1, text: "export function parse(input: string) {" },
      { op: "del", oldLine: 2, newLine: null, text: "  return input.trim() || null;" },
      { op: "ins", oldLine: null, newLine: 2, text: "  return input.trim();" },
      { op: "same", oldLine: 3, newLine: 3, text: "}" },
    ] }],
  };
  const diff = mod.__internals.toDiff({ callId: "render", content: JSON.stringify(payload) });
  assert.ok(typeof mod.__internals.render === "function", "render must be exposed once registered");
  const tree = mod.__internals.render(diff);
  const flat = [];
  (function walk(n) {
    if (!n) return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (typeof n === "string") { flat.push(n); return; }
    flat.push((n.props && n.props.className) || "");
    // A component type is a function here; call it so the tree keeps descending.
    let kids = n.kids || [];
    if (typeof n.type === "function") {
      try { const inner = n.type(n.props); kids = inner ? [inner] : []; } catch (e) { return; }
    }
    kids.forEach(walk);
  })(tree);
  const cls = flat.join(" ");
  // Two columns are two cell classes side by side. They used to be two wrapper elements
  // (`dsw-2p-col`), which let a hunk separator be drawn twice at different heights and put every
  // row after it opposite the wrong one; the flat grid makes that structurally impossible.
  assert.match(cls, /dsw-2p-row-l/, "the old column");
  assert.match(cls, /dsw-2p-row-r/, "the new column");
  // A line is drawn as one span per syntax token now, and `flat` holds class names and text
  // together. The text assertion therefore runs over the walk's TEXT children only; joining the
  // whole list mixes `dsw-2p-col` into the line and never matches.
  const text = [];
  (function gather(n) {
    if (!n) return;
    if (Array.isArray(n)) { n.forEach(gather); return; }
    if (typeof n === "string") { text.push(n); return; }
    let kids = n.kids || [];
    if (typeof n.type === "function") {
      try { const inner = n.type(n.props); kids = inner ? [inner] : []; } catch (e) { return; }
    }
    kids.forEach(gather);
  })(tree);
  const drawn = text.join("");
  assert.ok(drawn.includes("  return input.trim();"), "the inserted line is drawn");
  assert.ok(drawn.includes("  return input.trim() || null;"), "the deleted line is drawn");
  assert.ok(flat.includes("1") && flat.includes("2"), "line numbers are drawn");
});

test("an update row is split across the two columns", () => {
  // `portable@1` writes an update as one sentence, `old → new`. Side by side that has to become
  // the old half on the left and the new half on the right; drawing the combined text twice leaves
  // neither column saying what that side actually contains.
  const { mod } = load();
  const payload = {
    name: "a.docx",
    hunks: [{ header: "@@", lines: [
      { op: "mod", oldLine: 1, newLine: 1, text: "甲方应于 45 日内交付 → 甲方应于 30 日内交付" },
    ] }],
  };
  const diff = mod.__internals.toDiff({ callId: "split", content: JSON.stringify(payload) });
  const flat = [];
  (function walk(n) {
    if (!n) return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n === "string") { flat.push(n); return; }
    let kids = n.kids || [];
    if (typeof n.type === "function") { try { const i = n.type(n.props); kids = i ? [i] : []; } catch (e) { return; } }
    kids.forEach(walk);
  })(mod.__internals.render(diff));
  assert.ok(flat.includes("甲方应于 45 日内交付"), "left column keeps the old text");
  assert.ok(flat.includes("甲方应于 30 日内交付"), "right column keeps the new text");
  assert.ok(!flat.includes("甲方应于 45 日内交付 → 甲方应于 30 日内交付"), "the combined sentence is not drawn");
});

test("an edit inside one line is not reported as identical", () => {
  // The card used to derive its rows from `old_string`/`new_string` compared line by line. An edit
  // whose change sits INSIDE one line (`45 日` → `30 日`) has no differing line index, so the card
  // said "两版内容一致" over a file the agent had just changed — the exact screen a reader sees when
  // the plugin is installed. The payload the host half writes into `meta` is the authority.
  const { mod } = load();
  const payload = {
    schema: "diffs.work/portable@1",
    operation: "update",
    family: "docx",
    path: "协议样例.docx",
    summary: "1 insertion(s) / 1 deletion(s) across 1 part(s)",
    added: 1,
    removed: 1,
    hunks: [{
      header: "@@ -1,1 +1,1 @@",
      lines: [{ op: "mod", oldLine: 1, newLine: 1, text: "交付：45 日内 → 交付：30 日内" }],
    }],
  };
  const block = {
    callId: "single-line",
    name: "edit",
    argsRaw: JSON.stringify({
      file_path: "协议样例.docx",
      old_string: "交付：45 日内",
      new_string: "交付：30 日内",
    }),
    meta: payload,
  };
  const diff = mod.__internals.toDiff(block);
  assert.equal(diff.added, 1, "the payload's count is used");
  assert.equal(diff.hunks.length, 1, "the payload's row is drawn");
  assert.equal(diff.summary, "1 insertion(s) / 1 deletion(s) across 1 part(s)");
});

test("the tail draws a card for a host that passes no sessionId (DSH 0.2.2)", () => {
  // The desktop app reports release 0.2.2-rc.5 and its bundle renders
  //   renderSlot('conversation.chat.turnTail', { turn, seq, openFile })
  // — three fields, no sessionId. Keying ownership on sessionId alone returned null there, so the
  // card could never draw on the version the user runs, while every web test on 0.1.6 passed.
  const { mod } = load();
  const payload = {
    schema: "diffs.work/portable@1",
    name: "a.ts",
    kind: "code",
    hunks: [{ header: "@@", lines: [
      { op: "del", oldLine: 1, newLine: null, text: "const a = 1;" },
      { op: "add", oldLine: null, newLine: 1, text: "const a = 2;" },
    ] }],
  };
  mod.__internals.recordCard(mod.__internals.toDiff({ callId: "c1", name: "edit", meta: payload }));

  // NOTE: this test does NOT protect the `seq` fallback. Audited by deleting the fallback and
  // rerunning the suite — all 29 still passed, and the app still drew its card. The fallback is only
  // reached on the store path, and that path claims every unclaimed record before it compares, so
  // an empty ownerKey still matches. The `fromChat` path — the one the web app uses — never reads
  // ownerKey at all.
  //
  // Kept as a behaviour assertion (0.2.2 props produce a tail with the payload), and recorded here
  // so nobody mistakes it for coverage of the fallback.
  const tree = mod.__internals.turnTail({ turn: { turn: 1 }, seq: 42 });
  assert.ok(tree !== null && tree !== undefined, "0.2.2 props must still yield a tail");
  const html = JSON.stringify(tree);
  assert.match(html, /diffs-turn-tail/, "the seat must render");
  // The record is passed to the card component; `diffs-card` only appears once that component
  // renders, so the assertion is on the payload the seat hands it.
  assert.match(html, /"callId":"c1"/, "the card element must be inside the seat");
  assert.match(html, /"name":"a.ts"/, "and it must carry the recorded payload");
});

test("the tail also draws with 0.1.6 props, which carry sessionId", () => {
  const { mod } = load();
  const payload = {
    schema: "diffs.work/portable@1",
    name: "b.ts",
    kind: "code",
    hunks: [{ header: "@@", lines: [
      { op: "del", oldLine: 1, newLine: null, text: "const b = 1;" },
      { op: "add", oldLine: null, newLine: 1, text: "const b = 2;" },
    ] }],
  };
  mod.__internals.recordCard(mod.__internals.toDiff({ callId: "c2", name: "edit", meta: payload }));
  const tree = mod.__internals.turnTail({ turn: { turn: 1 }, seq: 43, sessionId: "session-abc" });
  assert.ok(tree !== null && tree !== undefined, "0.1.6 props must yield a tail");
  assert.match(JSON.stringify(tree), /"callId":"c2"/, "the card element must be inside the seat");
});

test("the tail draws with exactly the props DSH 0.2.2's contract declares", () => {
  // Verified against @deepseek-ai/dsh-client-ui-chat@0.2.2-rc.5, whose
  //   export interface TurnTailOwnerProps { turn: TurnLocation; seq: number; openFile: (path) => void }
  // has no sessionId, and whose slot types mention sessionId nowhere else. The desktop app runs that
  // release, so this is the shape that decides whether its card appears at all.
  const { mod } = load();
  const payload = {
    schema: "diffs.work/portable@1",
    name: "合同.docx",
    kind: "binary",
    family: "docx",
    hunks: [{ header: "## 正文", lines: [
      { op: "del", oldLine: 1, newLine: null, text: "交付：30 日内" },
      { op: "add", oldLine: null, newLine: 1, text: "交付：45 日内" },
    ] }],
  };
  mod.__internals.recordCard(mod.__internals.toDiff({ callId: "d022", name: "bash", meta: payload }));

  const tree = mod.__internals.turnTail({ turn: { turn: 1 }, seq: 77, openFile: () => {} });
  assert.ok(tree !== null && tree !== undefined, "0.2.2 props must render a tail");
  const html = JSON.stringify(tree);
  assert.match(html, /diffs-turn-tail/, "the seat renders");
  assert.match(html, /"callId":"d022"/, "with the card inside");
});

test("a document row tints the words that changed, in the default side-by-side view", () => {
  // The kernel reports word-level `segments` for a paired paragraph edit. Two rounds went into the
  // payload carrying them; this asserts they reach the DOM, which is the part that kept failing.
  // Rendering the tree headlessly is the reproducible form of that check — driving a real agent to
  // edit a .docx produced different code paths from run to run.
  const { mod } = load();
  const payload = {
    name: "contract.docx",
    kind: "binary",
    binary: false,
    hunks: [{
      header: "## 正文",
      lines: [{
        kind: "update",
        oldLine: null,
        newLine: null,
        text: "交付：30 日内交付。 → 交付：45 日内交付。",
        paired: true,
        segments: [
          { op: "same", text: "交付：" },
          { op: "del", text: "30" },
          { op: "ins", text: "45" },
          { op: "same", text: " 日内交付。" },
        ],
      }],
    }],
  };
  const diff = mod.__internals.toDiff({ callId: "doc", content: JSON.stringify(payload) });
  const tree = mod.__internals.render(diff);
  const classes = [];
  (function walk(n) {
    if (!n) return;
    if (Array.isArray(n)) { n.forEach(walk); return; }
    if (typeof n === "string") return;
    classes.push((n.props && n.props.className) || "");
    let kids = n.kids || [];
    if (typeof n.type === "function") {
      try { const inner = n.type(n.props); kids = inner ? [inner] : []; } catch { return; }
    }
    kids.forEach(walk);
  })(tree);
  const flat = classes.join(" ");
  assert.match(flat, /dsw-seg-ins/, "the inserted word must be tinted");
  assert.match(flat, /dsw-seg-del/, "the deleted word must be struck");
});

// REMOVED: a test for the `path` → `name` mapping in `parseResult`'s direct branch.
//
// It passed with the mapping deleted from both call sites, and with the record name hard-coded to
// "diff" — for this input shape `toDiff` reaches the name another way, so the assertion could not
// fail. Rather than keep a green test that protects nothing, it is gone; the mapping stays because
// the screenshot that found the bug showed the real symptom, and the fix is what a reader can see in
// the diff. Writing it properly needs an input that reaches the direct branch and nothing else,
// which I did not find.

test("the split view keeps its hunk boundaries and one row per pair", () => {
  // The card used to flatten every payload into ONE synthetic hunk, so the separators a reader
  // needs on a long comparison vanished — and with them the site's `@@ … @@` landmarks. Two hunks
  // in must be two hunks out, each keeping its header.
  const { mod } = load();
  const payload = {
    schema: "diffs.work/portable@1", name: "a.ts", kind: "code",
    hunks: [
      { header: "@@ -1,2 +1,2 @@", lines: [{ op: "mod", oldLine: 1, newLine: 1, text: "x → y" }] },
      { header: "@@ -10,2 +10,3 @@", lines: [{ op: "add", oldLine: null, newLine: 11, text: "z" }] },
    ],
  };
  const diff = mod.__internals.toDiff({ callId: "hh", content: JSON.stringify(payload) });
  assert.equal(diff.hunks.length, 2, `hunks kept: ${diff.hunks.length}`);
  assert.equal(diff.hunks[1].header, "@@ -10,2 +10,3 @@");

  // And the split view draws exactly one separator between them, spanning both columns: emitted
  // per column it sat at different heights on each side and put every following row out of step.
  const flat = [];
  (function walk(n) {
    if (!n) return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (typeof n === "string") { flat.push(n); return; }
    let kids = n.kids || [];
    if (typeof n.type === "function") { try { const i = n.type(n.props); kids = i ? [i] : []; } catch (e) { return; } }
    kids.forEach(walk);
  })(mod.__internals.render(diff));
  assert.equal(flat.filter((x) => typeof x === "string" && x.startsWith("@@ -10")).length, 1, "one separator");
});

test("the split grid pairs cells as named tracks, not auto-placed items", () => {
  // Every alignment bug in this view came from the same place: a cell placed by flow rather than by
  // track, so a 4px ruler or a full-width separator could steal half of a pair's row. The sheet
  // names its columns and assigns each side one; that is what makes drift structurally impossible.
  const src = readFileSync(SRC, "utf8");
  assert.match(src, /\[ruler\] 4px \[old\] 1fr \[new\] 1fr/, "named tracks");
  assert.match(src, /\.dsw-2p \.dsw-ruler\{grid-column:ruler;grid-row:1 \/ -1\}/, "the ruler spans every row");
  assert.match(src, /\.dsw-2p-gap\{grid-column:1 \/ -1/, "a separator spans the whole grid");
  // A text cell whose base size is its own content overflows the column instead of wrapping inside
  // it (measured: 414px of line in a 316px cell), which reads as the sides drifting apart.
  assert.match(src, /\.dsw-2p-side > \.dsw-2p-txt\{flex:1 1 0;min-width:0/, "the text wraps inside its cell");
});
