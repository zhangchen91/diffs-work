import test from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const BIN = path.resolve(HERE, "../lib/bin.js");
const TMP = path.join(HERE, "tmp");

function pair(a = "export const n = 1;\n", b = "export const n = 2;\n") {
  mkdirSync(TMP, { recursive: true });
  const oldF = path.join(TMP, "a.ts");
  const newF = path.join(TMP, "b.ts");
  writeFileSync(oldF, a);
  writeFileSync(newF, b);
  return [oldF, newF];
}

test("manifest declares the git host and commands", () => {
  const m = JSON.parse(execFileSync(BIN, ["manifest"], { encoding: "utf8" }));
  assert.equal(m.host, "git");
  assert.ok(m.commands.includes("difftool"));
  assert.ok(m.commands.includes("external"));
  assert.match(m.description, /terminal/i);
});

test("config wires plain git diff (diff.external) and never opens a browser", () => {
  const out = execFileSync(BIN, ["config"], { encoding: "utf8" });
  assert.match(out, /diff\.external/);
  assert.match(out, /difftool\.diffs\.cmd/);
  assert.match(out, /external/);
  assert.doesNotMatch(out, /--open/);
  assert.doesNotMatch(out, /xdg-open|openBrowser|http/);
});

test("difftool renders a semantic terminal diff with ANSI colors", () => {
  const [a, b] = pair();
  const out = execFileSync(BIN, ["difftool", "--color", a, b], { encoding: "utf8" });
  assert.match(out, /▎/);                    // path header
  assert.match(out, /\+1\/-1/);                // site-style counts summary
  assert.match(out, /\x1b\[/);               // ANSI present with --color
  assert.match(out, /export const n/);
});

test("default header matches the site's By block view (no syntax counters)", () => {
  // The site's DEFAULT header is "<n> changed block(s) · +A/-R · S symbol(s) touched" plus an
  // engine badge and "<x>+ / <y>~ sym". Syntax counters / rename labels live in the By syntax tab.
  const root = path.resolve(HERE, "../../..");
  const out = execFileSync(BIN, ["difftool", "--no-color",
    path.join(root, "test-cases/all-ops/ts.before.ts"),
    path.join(root, "test-cases/all-ops/ts.after.ts"),
  ], { encoding: "utf8" });
  assert.match(out, /\d+ changed block\(s\) · \+\d+\/-\d+/);
  assert.match(out, /\d+ sym\(s\) touched|symbol\(s\) touched/);
  assert.match(out, /sym$/m);
  assert.match(out, /rules-core\.wasm/);
  assert.doesNotMatch(out, /~4 改/);
  assert.doesNotMatch(out, /重命名 legacyRound/);
});

test("--syntax shows AST counters (same source as the site's By syntax view)", () => {
  const root = path.resolve(HERE, "../../..");
  const out = execFileSync(BIN, ["difftool", "--no-color", "--syntax",
    path.join(root, "test-cases/all-ops/ts.before.ts"),
    path.join(root, "test-cases/all-ops/ts.after.ts"),
  ], { encoding: "utf8" });
  assert.match(out, /~4 改/);
  assert.match(out, /↔3 移动/);
  assert.match(out, /\+10 增/);
  assert.match(out, /−4 删/);
  assert.match(out, /重命名 legacyRound → roundHalfUp/);
});

test("difftool with --no-color emits plain text with inline markers", () => {
  const [a, b] = pair();
  const out = execFileSync(BIN, ["difftool", "--no-color", a, b], { encoding: "utf8" });
  assert.doesNotMatch(out, /\x1b\[/);
  // Without colour, changed tokens are bracketed so "1 → 2" stays readable.
  assert.match(out, /\[-1-\]/);
  assert.match(out, /\[\+2\+\]/);
});

test("rows are ordered by NEW file line number, not by operation kind", () => {
  // A hunk that moves code and another that edits it must be interleaved by the new line numbers,
  // not printed as two separate operation-grouped blocks. Use the repo's own move fixture.
  const root = path.resolve(HERE, "../../..");
  const out = execFileSync(BIN, ["difftool", "--no-color",
    path.join(root, "test-cases/all-ops/ts.before.ts"),
    path.join(root, "test-cases/all-ops/ts.after.ts"),
  ], { encoding: "utf8" });
  const newNos = [...out.matchAll(/^\s*\d+\s+(\d+)\s+[│+\-~ ]/gm)].map((m) => Number(m[1]));
  const withNos = newNos.filter((n) => n > 0);
  // New-file line numbers should be non-decreasing as you read top to bottom.
  for (let i = 1; i < withNos.length; i += 1) {
    assert.ok(withNos[i] >= withNos[i - 1], `line ${withNos[i]} came after ${withNos[i - 1]}`);
  }
});

test("a leading flag before paths is parsed correctly", () => {
  const [a, b] = pair();
  const out = execFileSync(BIN, ["difftool", "--json", a, b], { encoding: "utf8" });
  const r = JSON.parse(out);
  assert.equal(r.schema, "diffs.work/portable@1");
});

test("pptx renders slides with word-level / add-delete rows (no pdf warnings)", () => {
  const root = path.resolve(HERE, "../../..");
  const out = execFileSync(BIN, ["difftool", "--no-color",
    path.join(root, "test-cases/all-ops/ppt.before.pptx"),
    path.join(root, "test-cases/all-ops/ppt.after.pptx"),
  ], { encoding: "utf8" });
  assert.match(out, /▎/);
  assert.match(out, /## 第 \d+ 页/);   // slide sections
  assert.match(out, /[+\-~]/);          // change rows
});

test("pptx slide moves show which page went where (kernel from/to not dropped)", () => {
  const root = path.resolve(HERE, "../../..");
  const out = execFileSync(BIN, ["difftool", "--no-color",
    path.join(root, "test-cases/ppt/04-move-slide.before.pptx"),
    path.join(root, "test-cases/ppt/04-move-slide.after.pptx"),
  ], { encoding: "utf8" });
  // The kernel reports a slide swap as kind=move with from/to; the renderer must say so.
  assert.match(out, /第 2 页 → 第 3 页/);
  assert.match(out, /第 3 页 → 第 2 页/);
  assert.match(out, /回购安排/);
  assert.match(out, /附则/);
});

test("xlsx cells are paired by ref into one readable row each", () => {
  const root = path.resolve(HERE, "../../..");
  const out = execFileSync(BIN, ["difftool", "--no-color",
    path.join(root, "test-cases/all-ops/excel.before.xlsx"),
    path.join(root, "test-cases/all-ops/excel.after.xlsx"),
  ], { encoding: "utf8" });
  // Same ref must not appear as two orphan −/+ lines; it is one "A6: old → new" row.
  assert.match(out, /A6: A-005 → A-006/);
  assert.match(out, /C4: 30 → 35/);
  assert.doesNotMatch(out, /A6 A-005 →/);
});

test("pdf renders page changes and suppresses pdf.js polyfill warnings", () => {
  const root = path.resolve(HERE, "../../..");
  let stderr = "";
  const out = execFileSync(BIN, ["difftool", "--no-color",
    path.join(root, "test-cases/all-ops/pdf.before.pdf"),
    path.join(root, "test-cases/all-ops/pdf.after.pdf"),
  ], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
  assert.match(out, /▎/);
  assert.match(out, /## page \d+/);
  assert.doesNotMatch(out, /Cannot polyfill|standardFontDataUrl|@napi-rs/);
});

test("external (GIT_EXTERNAL_DIFF 7 args) renders the real path and exits 0", () => {
  const [a, b] = pair();
  const cwd = process.cwd();
  const out = execFileSync(BIN, ["external", "src/file.ts", a, "abc123", "100644", b, "def456", "100644"], {
    encoding: "utf8",
    cwd,
  });
  // The real repo path (args[0]), not a git-blob temp path.
  assert.match(out, /src\/file\.ts/);
  assert.doesNotMatch(out, /git-blob/);
  assert.match(out, /export const n/);
});
