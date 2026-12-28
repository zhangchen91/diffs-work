/**
 * Publish the fixtures in `test-cases/` to the web apps' `/examples/` URL.
 *
 * `test-cases/` is the single source of truth — there is no second `examples/` tree to keep in
 * step. File-type folders are flattened (their names are unique), and `all-ops/` is published
 * under `/examples/allops/`, which is what the site links to.
 *
 * The destination is replaced as a whole: an old fixture left behind would answer 200 for a URL
 * the repo no longer has (the SPA fallback), and the kernel would parse HTML as a zip.
 */
import { cp, mkdir, readdir, rm } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(fileURLToPath(new URL("..", import.meta.url)));
const SRC = path.join(ROOT, "test-cases");
const isJunk = (src) => path.basename(src) === ".DS_Store" || src.endsWith("README.md") || src.endsWith(".case.json");

for (const app of ["website", "local"]) {
  const dst = path.join(ROOT, `apps/${app}/public/examples`);
  await rm(dst, { recursive: true, force: true });
  await mkdir(dst, { recursive: true });
  for (const entry of await readdir(SRC, { withFileTypes: true })) {
    // all-ops is published by its own rule below.
    if (!entry.isDirectory() || entry.name === "all-ops") continue;
    for (const file of await readdir(path.join(SRC, entry.name), { withFileTypes: true })) {
      if (!file.isFile() || isJunk(file.name)) continue;
      await cp(path.join(SRC, entry.name, file.name), path.join(dst, file.name));
    }
  }
  await cp(path.join(SRC, "all-ops"), path.join(dst, "allops"), {
    recursive: true,
    filter: (src) => !isJunk(src) && !src.endsWith("expected.json"),
  });
  console.log(`[sync-examples] test-cases → apps/${app}/public/examples`);
}
