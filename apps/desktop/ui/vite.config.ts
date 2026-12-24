import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { copyFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";

/** Put the WASM kernel where `loadRustEngine` looks for it. */
function engineAssets() {
  return {
    name: "diffs-engine-assets",
    closeBundle() {
      const from = resolve(__dirname, "../../../apps/local/public/engine");
      const to = resolve(__dirname, "dist/engine");
      try {
        mkdirSync(resolve(to, "rules-core"), { recursive: true });
        copyFileSync(resolve(from, "rules-core/diffs-engine.wasm"), resolve(to, "rules-core/diffs-engine.wasm"));
      } catch {
        // A build without the engine still runs; only the document lanes need it.
      }
    },
  };
}

// The diff views come from @diffs/diff-ui, so Tailwind has to scan that package
// too — the same @source line the local viewer carries, for the same reason.
export default defineConfig({
  // Tauri serves the bundle over its own protocol from a flat directory: an
  // absolute `/assets/…` would resolve outside it and every script would 404,
  // leaving a blank window. Relative paths work under both tauri:// and http://.
  base: "./",
  plugins: [react(), tailwindcss(), engineAssets()],
  server: { port: 5174, strictPort: true },
  build: { outDir: "dist", emptyOutDir: true, target: "safari16" },
});
