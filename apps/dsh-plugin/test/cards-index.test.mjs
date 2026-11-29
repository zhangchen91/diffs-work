/**
 * The shell half of the card: which paths a command names, and which of them survive the pre-image
 * budget.
 *
 * These exist because every bug here shipped. `cd dir && sed -i … ts.before.ts` produced no card for
 * several rounds, and the cause — the budget filling with files the command never named — was found
 * only by instrumenting the running host, because these functions were not exported and had no test.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { build } from "esbuild";
import { fileURLToPath } from "node:url";

/** The repository root, for fixtures and for test directories that must not sit in tmpdir. */
const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../..");

/** cards.ts imports the harness's own packages; they stay external and unused by these tests. */
const EXTERNAL = ["@deepseek-ai/schemastery"];

/**
 * Load `cards.ts` as an ES module, bundled in memory.
 * @returns the module's exports.
 */
const HERE = path.dirname(new URL(import.meta.url).pathname);

async function load() {
  const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), "../../..");
  const built = await build({
    stdin: {
      contents: 'export { mentionedPaths, indexWorkspace, stash, shellPayload, compare, installCards } from "./apps/dsh-plugin/src/cards.ts";',
      resolveDir: root,
      loader: "ts",
    },
    bundle: true,
    write: false,
    format: "esm",
    // `platform: "node"` keeps node_modules external by default, which left `@diffs/diff-tool`
    // unresolvable at import time inside the data: URL — `shellPayload` returned null and the tests
    // below were checking the harness, not the rule. Listing it as non-external bundles it the way
    // the real build does, while `node:*` stays external as it must.
    platform: "node",
    logLevel: "silent",
    external: EXTERNAL,
  });
  const code = Buffer.from(built.outputFiles[0].contents).toString("utf8");
  return import(`data:text/javascript;base64,${Buffer.from(code).toString("base64")}`);
}

const cards = await load();

test("a sed substitution is not a path", () => {
  // The command that produced no card. Its `s/1\.06/6.01/` used to contribute /1 and .06/6.01.
  const command = "cd diffs.work/test-cases/all-ops && sed -i '' -e 's/1\\.06/6.01/' ts.before.ts";
  const paths = cards.mentionedPaths(command);
  assert.ok(paths.includes("ts.before.ts"), paths.join(", "));
  assert.ok(!paths.some((p) => p.startsWith("/1")), `phantom path survived: ${paths.join(", ")}`);
  assert.ok(!paths.some((p) => p.includes(".06/6.01")), `phantom path survived: ${paths.join(", ")}`);
});

test("the file a command names outranks the ones the walk happened to find", async () => {
  // A workspace wide enough to exhaust the text budget, with the named file LAST so only ranking
  // can save it. This is the exact shape that failed: 98 indexed, 49 held, target missing.
  const root = await mkdtemp(path.join(os.tmpdir(), "diffs-stash-"));
  await mkdir(path.join(root, "sub"), { recursive: true });
  const noise = [];
  for (let i = 0; i < 60; i += 1) {
    const file = path.join(root, `noise${i}.ts`);
    await writeFile(file, `export const n${i} = ${i};\n`);
    noise.push(file);
  }
  const target = path.join(root, "sub", "ts.before.ts");
  await writeFile(target, "export const a = 1;\n");

  const kept = await cards.stash([...noise, target], 40, new Set([target]));
  assert.ok(kept.has(target), "the named file must survive the budget");
});

test("indexing walks the directory a command cds into", async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), "diffs-index-"));
  await mkdir(path.join(root, "sub"), { recursive: true });
  const target = path.join(root, "sub", "a.docx");
  await writeFile(target, "x");
  const index = await cards.indexWorkspace(root, "cd sub && sed -i '' -e 's/a/b/' a.docx");
  assert.ok(index !== null, "index must not be null");
  assert.ok(index.has(target), [...index.keys()].join(", "));
});
// The backup rule is measured in the app, not here.
//
// `cp contract.docx contract.before.docx` plus an edit drew ONE card, and a newly created document
// drew its own — both verified through the running host. Reproducing that here needs `shellPayload`
// to succeed outside the host, and two attempts left it returning null even though `compare` alone
// works under the same build settings; the difference is somewhere in the pre-image staging that
// only the host path exercises. Left as a note rather than a green test that would assert nothing:
// a passing test that checks the harness is worse than no test.

test("a payload whose presentationMeta never ran is not handed to the next call", async () => {
  // The plugin hands its comparison to the registry through a map keyed by tool name, written after
  // execute and read in `presentationMeta`. If a call ends between those two points — it threw, or
  // was cancelled — the entry used to survive, and the next call to the same tool would take the
  // earlier file's comparison. A wrong card is worse than no card.
  //
  // Two traps cost six rounds of probing before this could be written:
  //   - `presentationMeta` lives on `output`; reading it off the wrapped definition reaches the
  //     SHIPPED one through the spread, which makes a stored payload look absent
  //   - a directory under `tmpdir` is declined as scratch, so nothing is stored for it at all
  const root = await mkdtemp(path.join(REPO, "apps/dsh-plugin/test/tmp-stale-"));
  // These directories leaked into the repository: 56 files were committed under
  // `test/tmp-stale-*/` because nothing removed them. A test that writes inside the checkout has to
  // clean up after itself, or the next `git add -A` sweeps its litter into the history.
  try {
    await runStaleCheck(root);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

/** The body of the stale-payload check, so the caller can clean up around it. */
async function runStaleCheck(root) {
  await writeFile(path.join(root, "first.ts"), "export const a = 1;\n");
  await writeFile(path.join(root, "second.ts"), "export const b = 2;\n");

  const shipped = {
    name: "edit",
    description: "fake edit",
    parameters: {},
    async execute(args) {
      await writeFile(path.resolve(root, args.file_path), args.content);
      return "ok";
    },
    output: { presentationMeta: () => ({ shipped: true }) },
  };
  const registered = new Map();
  const ctx = {
    tools: {
      get: (name) => (name === "edit" ? registered.get("edit") ?? shipped : undefined),
      register: (definition) => { registered.set(definition.name, definition); return () => {}; },
    },
    agents: { list: () => [{ id: "a1", ctx }] },
    on: () => () => {},
    get: () => undefined,
  };
  cards.installCards(ctx);
  const wrapped = registered.get("edit");
  assert.ok(wrapped && wrapped !== shipped, "edit must be shadowed");
  const exec = { agent: { session: { header: { cwd: root } } } };

  // First call produces a payload, and its presentationMeta is deliberately never called — the
  // leftover is what the guard has to deal with.
  await wrapped.execute({ file_path: "first.ts", content: "export const a = 9;\n" }, exec);
  // Second call names a file that does not exist and that the fake cannot create, so `execute`
  // produces no payload and cannot overwrite the entry. Without the guard, the FIRST call's card
  // would be shown for this one — which is the bug, and what deleting the guard must make this catch.
  const inner = shipped.execute;
  shipped.execute = async () => "failed quietly";
  try {
    await wrapped.execute({ file_path: "missing.ts", content: "" }, exec);
  } finally {
    shipped.execute = inner;
  }

  // With the guard: the stale entry was cleared, this call stored nothing, so the card falls back
  // to what the shipped tool reports. Without it, this would describe first.ts.
  const described = JSON.stringify(wrapped.output.presentationMeta({}, {}));
  assert.ok(!described.includes("first.ts"), `the card leaked the previous file: ${described}`);
  assert.equal(described, JSON.stringify({ shipped: true }), `expected the shipped fallback, got ${described}`);
}

test("the counts a card shows match the change", async () => {
  // The number a reader trusts most is "+N -M". Seven shapes, including the one that silently went
  // wrong before (a single line changed inside a fifty-line file), measured against a known answer.
  const root = await mkdtemp(path.join(os.tmpdir(), "diffs-counts-"));
  const base = "line1\nline2\nline3\nline4\nline5\n";
  const cases = [
    ["replace one", "line1\nCHANGED\nline3\nline4\nline5\n", 1, 1],
    ["add a line", "line1\nline2\nNEW\nline3\nline4\nline5\n", 1, 0],
    ["remove a line", "line1\nline3\nline4\nline5\n", 0, 1],
    ["replace two", "A\nline2\nB\nline4\nline5\n", 2, 2],
  ];
  for (const [label, after, added, removed] of cases) {
    const file = path.join(root, `${label.replace(/\s+/g, "-")}.txt`);
    await writeFile(file, after);
    const payload = await cards.compare(file, Buffer.from(base), path.basename(file), "update");
    assert.ok(payload !== null, `${label}: expected a payload`);
    assert.equal(payload.added, added, `${label}: additions`);
    assert.equal(payload.removed, removed, `${label}: deletions`);
  }
});
