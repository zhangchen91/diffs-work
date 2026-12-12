#!/usr/bin/env node
/**
 * diffs-plugin-git — CLI entry: difftool | external | install | uninstall | config | manifest.
 * Pure terminal output: never opens a browser or starts a server.
 */
import { execFileSync } from "node:child_process";
import { renderPair, gitConfigCommands, gitUnconfigCommands, manifest, runExternal } from "./index.ts";
import type { ColorMode } from "../../core/src/render.ts";

const args = process.argv.slice(2);
const cmd = args[0] ?? "help";
const rest = args.slice(1);

// pdf.js (bundled for the PDF kernel) prints polyfill/"standardFontDataUrl" warnings to stderr
// when run under bare Node. They are not diff content and would corrupt `git diff` output, so drop
// just those known warnings — real errors still pass through.
const PDF_NOISE = /@napi-rs\/canvas|Cannot polyfill|standardFontDataUrl|UnknownErrorException/i;
const origWarn = console.warn.bind(console);
const origError = console.error.bind(console);
const origLog = console.log.bind(console);
console.warn = (...a: unknown[]) => { if (!PDF_NOISE.test(a.map(String).join(" "))) origWarn(...a); };
console.error = (...a: unknown[]) => { if (!PDF_NOISE.test(a.map(String).join(" "))) origError(...a); };
// pdf.js emits its polyfill warnings via console.log; our own output goes to stdout via
// process.stdout.write, so filtering console.log here cannot drop real diff lines.
console.log = (...a: unknown[]) => { if (!PDF_NOISE.test(a.map(String).join(" "))) origLog(...a); };

function run(cmds: string[]): void {
  for (const c of cmds) execFileSync("/bin/sh", ["-c", c], { stdio: "inherit" });
}

/** Separate --flags from positional paths (git config may put flags first). */
function split(args: string[]): { flags: string[]; files: string[] } {
  return {
    flags: args.filter((a) => a.startsWith("--")),
    files: args.filter((a) => !a.startsWith("--")),
  };
}

function colorMode(flags: string[]): ColorMode | undefined {
  if (flags.includes("--no-color")) return "never";
  if (flags.includes("--color")) return "always";
  return undefined;
}

async function main(): Promise<void> {
  switch (cmd) {
    case "manifest":
      process.stdout.write(`${JSON.stringify(manifest, null, 2)}\n`);
      return;
    case "difftool": {
      const { flags, files } = split(rest);
      if (files.length < 2) {
        process.stderr.write("usage: diffs-plugin-git difftool <old> <new> [--no-color|--color] [--context N] [--json]\n");
        process.exitCode = 2;
        return;
      }
      const ctxFlag = flags.indexOf("--context");
      const context = ctxFlag >= 0 ? Number(rest[rest.indexOf("--context") + 1]) : undefined;
      await renderPair(files[0], files[1], undefined, {
        emit: flags.includes("--json") ? "json" : "text",
        color: colorMode(flags),
        context: Number.isFinite(context) ? context : undefined,
        ast: flags.includes("--ast"),
        syntax: flags.includes("--syntax"),
      });
      return;
    }
    case "external":
      return runExternal(rest);
    case "config":
      process.stdout.write(`${gitConfigCommands(process.argv[1]).join("\n")}\n`);
      return;
    case "install":
      run(gitConfigCommands(process.argv[1]));
      process.stdout.write("git → diffs.work terminal diff configured (plain `git diff` + `git difftool`).\n");
      return;
    case "uninstall":
      run(gitUnconfigCommands());
      process.stdout.write("git → diffs.work removed.\n");
      return;
    case "help":
    case "--help":
    case "-h":
      process.stdout.write(
        `diffs-plugin-git ${manifest.version} — render git diffs in the terminal (no browser)\n\n` +
          `  difftool <old> <new> [--no-color|--color] [--context N] [--ast] [--syntax] [--json]\n` +
          `  external <7|9 git args>       GIT_EXTERNAL_DIFF entry point (plain git diff)\n` +
          `  install                       set diff.external + difftool (global)\n` +
          `  uninstall                     remove that config\n` +
          `  config                        print the git config commands\n` +
          `  manifest                      print the plugin manifest\n`,
      );
      return;
    default:
      process.stderr.write(`unknown command: ${cmd}\n`);
      process.exitCode = 2;
  }
}

main().catch((err) => {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`);
  process.exitCode = 1;
});
