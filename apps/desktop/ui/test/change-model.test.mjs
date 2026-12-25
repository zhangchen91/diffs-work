/**
 * The desktop shell's change model.
 *
 * Every bug pinned here was reported against a shipped build and found by
 * looking at the window — the model is pure, so these cost nothing to run and
 * would have caught each one.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../../..");

let cached = null;
async function load() {
  if (cached) return cached;
  const { build } = await import("esbuild");
  const result = await build({
    entryPoints: [path.join(ROOT, "apps/desktop/ui/src/change-model.ts")],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    target: "node22",
    logLevel: "silent",
    // The shared package imports a stylesheet; a test has no output path for it.
    loader: { ".css": "empty" },
  });
  // Everything is bundled: a data: URL cannot resolve a bare specifier, so an
  // external import would leave the module unevaluatable.
  const bytes = result.outputFiles[0].contents;
  const url = `data:text/javascript;base64,${Buffer.from(bytes).toString("base64")}`;
  cached = await import(url);
  return cached;
}

test("a moved row stays a move, not an insertion", async () => {
  // The shell's map collapsed six kinds into three, so a relocated block was
  // drawn as an addition — fewer change types than the site for the same file.
  const { mapKind } = await load();
  assert.equal(mapKind("move"), "move");
  assert.equal(mapKind("style"), "style");
  assert.equal(mapKind("del"), "delete");
  assert.equal(mapKind("ctx"), "equal");
  assert.equal(mapKind("ins"), "insert");
});

test("a kind letter is one character, whatever the kind", async () => {
  // `new` was three times the width of `M`, so the column of letters was ragged.
  const { badgeOf } = await load();
  const w = (c) => badgeOf(c).length;
  assert.equal(w({ untracked: true, status: "??" }), 1);
  assert.equal(w({ untracked: false, status: "M " }), 1);
  assert.equal(w({ untracked: false, status: "D " }), 1);
  assert.equal(w({ untracked: false, status: "R " }), 1);
});

test("an untracked path is A, the same as an added one", async () => {
  // Two letters for one state is what the review objected to: `new` and `A`
  // meant the same thing and looked different.
  const { badgeOf } = await load();
  assert.equal(badgeOf({ untracked: true, status: "??" }), "A");
  assert.equal(badgeOf({ untracked: false, status: "A " }), "A");
  assert.equal(badgeOf({ untracked: false, status: "??" }), "A");
});

test("a deletion's name is struck through", async () => {
  const { nameTone } = await load();
  assert.equal(nameTone({ untracked: false, status: "D " }), "name-deleted");
  assert.equal(nameTone({ untracked: true, status: "??" }), "name-new");
  assert.equal(nameTone({ untracked: false, status: "M " }), "name-modified");
});

test("relative dates read as a person would say them", async () => {
  const { relativeDate } = await load();
  const now = Date.parse("2026-06-15T12:00:00");
  assert.equal(relativeDate("2026-06-15", now), "今天");
  assert.equal(relativeDate("2026-06-14", now), "昨天");
  assert.equal(relativeDate("2026-06-11", now), "4 天前");
  assert.equal(relativeDate("2026-06-01", now), "2 周前");
  assert.equal(relativeDate("2026-03-15", now), "3 个月前");
  assert.equal(relativeDate("2024-06-15", now), "2 年前");
});

test("a date that is not a date is shown as it came", async () => {
  // Falls back to `slice(5)`, the shape the column expects, rather than "NaN 天前".
  const { relativeDate } = await load();
  assert.equal(relativeDate("not-a-date"), "-date");
});

test("whitespace-insensitive comparison keeps the line count", async () => {
  // The renderer numbers rows by position, so the trimmed text must have exactly
  // as many lines as the original.
  const { trimWhitespace } = await load();
  const src = "  one\n\ttwo  \nthree\t\n";
  assert.equal(trimWhitespace(src).split("\n").length, src.split("\n").length);
  assert.equal(trimWhitespace(src), "one\ntwo\nthree\n");
});

test("an edit is one row kind per side, with both line numbers", async () => {
  const { hunksOf } = await load();
  const hunks = hunksOf("a\nb\nc\n", "a\nB\nc\n");
  const changed = hunks
    .flatMap((h) => h.lines)
    .filter((l) => l.kind !== "equal");
  assert.ok(changed.some((l) => l.kind === "delete"), "the old line is a deletion");
  assert.ok(changed.some((l) => l.kind === "insert"), "the new line is an insertion");
  // `undefined` would drop the key and make the row's position ambiguous.
  for (const l of hunks.flatMap((h) => h.lines)) {
    assert.ok(l.oldLine === null || typeof l.oldLine === "number");
    assert.ok(l.newLine === null || typeof l.newLine === "number");
  }
});

test("context rows carry both numbers, and the picker decides how many", async () => {
  const { hunksOf } = await load();
  const oldText = Array.from({ length: 20 }, (_, i) => `line ${i}`).join("\n");
  const newText = oldText.replace("line 10", "line ten");
  const tight = hunksOf(oldText, newText, 0);
  const wide = hunksOf(oldText, newText, 5);
  const ctx = (hs) => hs.flatMap((h) => h.lines).filter((l) => l.kind === "equal").length;
  assert.equal(ctx(tight), 0, "no context at 0");
  assert.ok(ctx(wide) > ctx(tight), "more context at 5");
  for (const l of wide.flatMap((h) => h.lines).filter((x) => x.kind === "equal")) {
    assert.equal(typeof l.oldLine, "number");
    assert.equal(typeof l.newLine, "number");
  }
});

test("word-level marks are dropped under the whitespace rule", async () => {
  // The pairing is computed over trimmed text while the row shows the original,
  // so the segments would sit at the wrong offsets. `pairInline` only marks runs
  // it can pair, so the plain case is built from a block where it does.
  const { hunksOf } = await load();
  const before = "function f() {\n  const total = item.price * item.qty;\n  return total;\n}\n";
  const plain = hunksOf(before, before.replace("item.qty", "item.quantity"));
  // Whitespace-only change: the same line, indented differently. Under the
  // whitespace rule there is no change at all, so there is nothing to mark.
  const trimmed = hunksOf("const a = 1;\n", "   const a = 1;\n", 3, true);
  const hasInline = (hs) => hs.flatMap((h) => h.lines).some((l) => Array.isArray(l.inline) && l.inline.length > 0);
  assert.ok(hasInline(plain), "the plain diff carries word marks");
  assert.equal(hasInline(trimmed), false, "the whitespace-insensitive one does not");
});

test("a commit's shortcodes become emoji, and unknown ones stay put", async () => {
  // The reference client renders `:sparkles:` as ✨; an unknown shortcode is left
  // as written rather than silently dropped.
  const { commitEmoji } = await load();
  assert.equal(commitEmoji(":sparkles: add the thing"), "✨ add the thing");
  assert.equal(commitEmoji("fix :bug: in staging"), "fix 🐛 in staging");
  assert.equal(commitEmoji(":not_a_real_code: stays"), ":not_a_real_code: stays");
  assert.equal(commitEmoji("no shortcode here"), "no shortcode here");
  // A colon that is not a shortcode is untouched.
  assert.equal(commitEmoji("refactor: split the module"), "refactor: split the module");
});


test("an edit's word marks are found from either side of the pair", async () => {
  // This is the bug the first test run found: the engine keys a pairing by its
  // pair ("2:2"), while a row knows only its own side's number — so a deletion
  // looked up "2:null" and never found its marks.
  const { inlineFor } = await load();
  const segs = [{ op: "delete", text: "qty" }, { op: "insert", text: "quantity" }];
  const table = { "2:2": segs };
  assert.deepEqual(inlineFor(table, 2, 2), segs, "a row that knows both sides");
  assert.deepEqual(inlineFor(table, 2, null), segs, "a deletion, knowing only its old line");
  assert.deepEqual(inlineFor(table, null, 2), segs, "an insertion, knowing only its new line");
  assert.equal(inlineFor(table, 3, 3), undefined, "a row with no pairing");
  assert.equal(inlineFor(undefined, 2, 2), undefined, "a diff that produced no marks");
});


test("a command palette query matches as a subsequence", async () => {
  const { matches } = await load();
  assert.equal(matches("", "git push"), true, "an empty query matches everything");
  assert.equal(matches("gp", "git push"), true, "in order, with gaps");
  assert.equal(matches("gp", "push git"), false, "order matters");
  assert.equal(matches("GIT", "git push"), true, "case is ignored");
});

test("a deletion's name is tinted and struck through", async () => {
  // `nameTone` was imported and never called for several rounds; the row drew
  // the same colour for every kind.
  const { nameTone } = await load();
  assert.equal(nameTone({ untracked: false, status: "D " }), "name-deleted");
  assert.equal(nameTone({ untracked: true, status: "??" }), "name-new");
  assert.equal(nameTone({ untracked: false, status: "M " }), "name-modified");
});

test("repository line totals add every file, and a binary file still counts", async () => {
  // One rule for the whole side: the change list, the status bar and the
  // directory heads all read this, so they cannot disagree.
  const { repoLineTotals } = await load();
  const totals = repoLineTotals([
    { additions: 10, deletions: 2, untracked: false },
    { additions: 0, deletions: 0, untracked: true },
    { additions: 3, deletions: 7, untracked: false },
  ]);
  // The untracked file counts as one change each way: `numstat` never listed it,
  // and a new file is not nothing.
  assert.deepEqual(totals, { add: 14, del: 10 });

  // A file git cannot diff by line — a binary, or an untracked path numstat
  // never saw — counts as one change in each direction rather than as nothing.
  const withBinary = repoLineTotals([
    { additions: 0, deletions: 0, untracked: false, binary: true },
    { additions: 0, deletions: 0, untracked: true },
  ]);
  assert.deepEqual(withBinary, { add: 2, del: 2 });
});
