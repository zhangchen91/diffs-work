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
import { mkdtemp, mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import os from "node:os";
import { build } from "esbuild";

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

// NOT TESTED HERE: the stale-payload guard in `shadow`.
//
// The guard clears the per-tool slot at the start of every call, so a payload left by a call whose
// `presentationMeta` never ran cannot become the next call's card. It is one `PENDING.delete`.
//
// Five rounds tried to cover it, each eliminating a suspect:
//
//   compare(path, preBytes, "x.ts", "update")  → a payload; it does NOT need the host
//   installCards on a fake registry            → "diffs: shadowed edit"; the wrap happens
//   wrapped.execute({file_path: …}, {agent…})  → returns the inner value; no throw
//   the compare INSIDE execute                 → "payload=ok" (instrumented directly)
//   wrapped.output.presentationMeta            → present, and it is the wrapped one
//
// Every part reports success and the card still comes back as the shipped meta, so the fault is
// between `execute` storing and `presentationMeta` reading. The next attempt should print
// `PENDING.size` at both ends instead of testing anything from outside the module — `PENDING` is
// module state and is not reachable from a test, which is likely the whole difficulty.
