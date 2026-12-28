#!/usr/bin/env node
/**
 * Built entry for the Claude Code plugin. Kept separate from src/index.ts so esbuild bundles a
 * single self-contained bin (same shape as apps/cli). Hook failures exit 0 silently.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { claudeSettings, manifest, mcpAddCommand, runPost, runSnapshot } from "./index.ts";
import { DIFF_TOOL } from "@diffs/diff-tool";

const argv = process.argv.slice(2);
const cmd = argv[0] ?? "";

async function main() {
  switch (cmd) {
    case "hook:claude-pre":
      runSnapshot();
      return;
    case "hook:claude-post":
      await runPost();
      return;
    case "mcp": {
      // Delegate to the CLI's stdio MCP server — one implementation, not a second one here.
      // DIFFS_CLI lets a packaged plugin point at the repo CLI; otherwise resolve relative to the
      // source tree (plugins/claude-code/lib -> apps/cli/lib/bin.js).
      const here = path.dirname(fileURLToPath(import.meta.url));
      const cliBin = process.env.DIFFS_CLI
        ? path.resolve(process.env.DIFFS_CLI)
        : path.resolve(here, "../../../apps/cli/lib/bin.js");
      const { spawn } = await import("node:child_process");
      const child = spawn(process.execPath, [cliBin, "mcp"], { stdio: "inherit" });
      child.on("exit", (code) => process.exit(code ?? 0));
      return;
    }
    case "config": {
      const here = path.dirname(fileURLToPath(import.meta.url));
      const bin = path.resolve(here, "bin.js");
      console.log(JSON.stringify(claudeSettings(bin), null, 2));
      console.log(`\n# MCP (optional):\n${mcpAddCommand(path.resolve(here, "../../../apps/cli/lib/bin.js"))}`);
      console.log(`\n# Tool declaration:\n${JSON.stringify(DIFF_TOOL, null, 2)}`);
      return;
    }
    case "install":
      // Print what to merge; never silently overwrite ~/.claude/settings.json (other tools own it).
      console.log(JSON.stringify(claudeSettings(process.argv[1] ?? "<plugin-bin>"), null, 2));
      return;
    case "manifest":
      console.log(JSON.stringify(manifest, null, 2));
      return;
    case "version":
      console.log(manifest.version);
      return;
    default:
      console.error("usage: diffs-plugin-claude <hook:claude-pre|hook:claude-post|mcp|config|install|manifest|version>");
      process.exitCode = 2;
  }
}

main().catch((err) => {
  // Hooks must not fail, but an explicit command may.
  console.error(err instanceof Error ? err.message : String(err));
  process.exitCode = 1;
});
