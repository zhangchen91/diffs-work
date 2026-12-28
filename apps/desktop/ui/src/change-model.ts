/**
 * The pure functions the desktop shell uses to describe a change.
 *
 * They lived inside a 600-line component, where the only way to check one was to
 * open the window and look — and several of the bugs reported against this shell
 * were in exactly these functions (a `kind` compared against an already-mapped
 * name, `new` three times the width of `M`). Extracted so a test can call them
 * without a window, a WebView or git.
 */
import { diffText } from "@diffs/core-text";
import type { Change } from "./git";
import type { RichHunk } from "@diffs/diff-ui";

/** The renderer's row kinds, in its vocabulary. */
export type RowKind = "equal" | "insert" | "delete" | "move" | "style";

/**
 * The engine's row kind, in the renderer's vocabulary.
 *
 * Every kind the engine emits is carried through: a relocated block is a `move`
 * and a reformat is a `style`, and folding either into `insert` is what made the
 * app show fewer change types than the website does for the same file.
 */
export function mapKind(k: string): RowKind {
  if (k === "equal" || k === "ctx") return "equal";
  if (k === "del" || k === "delete") return "delete";
  if (k === "move" || k === "moved") return "move";
  if (k === "style" || k === "reformatted") return "style";
  return "insert";
}

/**
 * One letter for a file's kind.
 *
 * `A` for a path git is not tracking or has added, `M` for a modification, `D`
 * for a deletion, `R` for a rename. One character each: `new` is three times the
 * width of `M` and a column of mixed widths is ragged.
 */
export function badgeOf(change: Pick<Change, "untracked" | "status">): string {
  if (change.untracked) return "A";
  const ch = change.status.trim();
  if (ch === "") return "M";
  const first = ch[0]!;
  if (first === "?") return "A";
  return first;
}

/** The colour class for a kind letter. */
export function badgeTone(badge: string): string {
  if (badge === "A") return "tone-add";
  if (badge === "D") return "tone-del";
  if (badge === "R") return "tone-ren";
  return "tone-mod";
}


/**
 * "3 天前" from a `YYYY-MM-DD` date.
 *
 * The reference client shows a relative time in its history, which is the form a
 * reader wants — "was this recent?" — with the exact date kept in the tooltip.
 */
export function relativeDate(iso: string, now: number = Date.now()): string {
  const then = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(then.getTime())) return iso.slice(5);
  const days = Math.floor((now - then.getTime()) / 86400000);
  if (days <= 0) return "今天";
  if (days === 1) return "昨天";
  if (days < 7) return `${days} 天前`;
  if (days < 30) return `${Math.floor(days / 7)} 周前`;
  if (days < 365) return `${Math.floor(days / 30)} 个月前`;
  return `${Math.floor(days / 365)} 年前`;
}

/**
 * The word-level pairing for one row, looked up from whichever side it has.
 *
 * The engine keys a pairing by its *pair* — a removal at old 2 and its
 * replacement at new 2 are `"2:2"` — while a row carries only its own side's
 * number. Reading the key off the row alone gave `"2:null"` and `"null:2"`, so
 * neither half of an edit ever found its marks.
 */
export function inlineFor(
  inline: Record<string, Array<{ op: "equal" | "insert" | "delete"; text: string }>> | undefined,
  oldLine: number | null,
  newLine: number | null,
): Array<{ op: "equal" | "insert" | "delete"; text: string }> | undefined {
  if (!inline) return undefined;
  // An edit: the row knows one side, the pairing was stored under both.
  if (oldLine != null && newLine != null) return inline[`${oldLine}:${newLine}`];
  // Half a pair: find the entry whose number on this row's side matches.
  const want = oldLine != null ? `${oldLine}:` : `:${newLine}`;
  for (const [key, segs] of Object.entries(inline)) {
    if (oldLine != null ? key.startsWith(want) : key.endsWith(want)) return segs;
  }
  return undefined;
}

/**
 * The text as far as a whitespace-insensitive comparison is concerned.
 *
 * Trailing spaces and the indentation of every line are dropped, so a
 * reformatted block does not read as a change. The line count is preserved —
 * one output line per input line — because the renderer numbers rows by position.
 */
export function trimWhitespace(text: string): string {
  return text
    .split("\n")
    .map((l) => l.trim())
    .join("\n");
}

/** Turn one file's two sides into the hunks the renderer takes. */
export function hunksOf(
  oldText: string,
  newText: string,
  context = 3,
  ignoreWhitespace = false,
): RichHunk[] {
  const result = ignoreWhitespace
    ? diffText(trimWhitespace(oldText), trimWhitespace(newText), context)
    : diffText(oldText, newText, context);
  const oldLines = ignoreWhitespace ? oldText.split("\n") : null;
  const newLines = ignoreWhitespace ? newText.split("\n") : null;
  return result.hunks.map((h) => ({
    header: h.header,
    lines: h.lines.map((l) => ({
      kind: mapKind(l.kind),
      // The trimmed text drove the comparison; the original is what is shown.
      text: (mapKind(l.kind) === "delete" ? oldLines?.[(l.oldLine ?? 1) - 1] : newLines?.[(l.newLine ?? 1) - 1]) ?? l.text,
      // `RichLine` uses null for "no line on this side"; `undefined` would drop
      // the key entirely and make the row's position ambiguous.
      oldLine: l.oldLine ?? null,
      newLine: l.newLine ?? null,
      // Not under `ignoreWhitespace`: the pairing was computed over trimmed text
      // while the row shows the original, so the segments would land wrong.
      //
      // A deletion has no new-side number, so `\`${oldLine}:${newLine}\`` reads
      // "2:null" and never matches the "2:2" the engine wrote — which is why no
      // word-level mark ever appeared. Look the pair up from either side.
      inline: ignoreWhitespace ? undefined : inlineFor(result.inline, l.oldLine, l.newLine),
    })),
  }));
}

/**
 * The common `:shortcode:` emoji, the ones that turn up in commit messages.
 *
 * The reference client ships the whole gemoji table; a review client needs the
 * dozen people actually type. Anything not here is left as written, which is
 * what the reference client does for an unknown shortcode too.
 */
const EMOJI: Record<string, string> = {
  sparkles: "✨", bug: "🐛", fire: "🔥", rocket: "🚀", tada: "🎉", white_check_mark: "✅",
  x: "❌", warning: "⚠️", wrench: "🔧", lock: "🔒", zap: "⚡", memo: "📝", book: "📖",
  "package": "📦", sparkle: "✨", art: "🎨", lipstick: "💄", recycle: "♻️", boom: "💥",
  construction: "🚧", rotating_light: "🚨", heavy_check_mark: "✔️", arrow_up: "⬆️",
  arrow_down: "⬇️", bulb: "💡", hammer: "🔨", mag: "🔍", ok_hand: "👌", thumbsup: "+1",
  eyes: "👀", clap: "👏", refuse: "🙅", no_entry: "⛔", checkered_flag: "🏁", pencil2: "✏️",
};

/**
 * Commit text with its `:shortcode:`s rendered.
 *
 * `:sparkles: add the thing` reads as `✨ add the thing`, as the reference client
 * shows it. A shortcode that is not in the table stays as written — dropping it
 * would silently change a message.
 */
export function commitEmoji(text: string): string {
  if (!text.includes(":")) return text;
  return text.replace(/:([a-z0-9_+-]+):/gi, (whole, name: string) => EMOJI[name.toLowerCase()] ?? whole);
}

/**
 * Prefix-subsequence match: every character of the query appears in the text, in
 * order. `gp` finds "git push", which is what a command palette should do.
 */
export function matches(query: string, text: string): boolean {
  if (!query) return true;
  const q = query.toLowerCase();
  const t = text.toLowerCase();
  let i = 0;
  for (const ch of t) {
    if (ch === q[i]) i += 1;
    if (i === q.length) return true;
  }
  return false;
}


/**
 * The repository's line totals — one rule for the header, the directory heads,
 * the file rows and the status bar.
 *
 * A file git cannot count by line — a binary, or an untracked path `numstat`
 * never listed — counts as one change each way rather than as nothing: it
 * changed, and "0 / 0" hides that.
 */
export function repoLineTotals(
  files: ReadonlyArray<{ additions: number; deletions: number }>,
): { add: number; del: number } {
  // The site counts a binary or an untracked file as `+0 −0` — it has no lines to
  // count — and this said `+1 −1` for the same file, so the header and the page
  // disagreed about it. One rule: the numbers, as recorded.
  let add = 0;
  let del = 0;
  for (const f of files) {
    add += f.additions;
    del += f.deletions;
  }
  return { add, del };
}

/**
 * The name class for a change's kind, which tints the row's file name.
 *
 * A deletion is struck through, an addition green — the reference client tints
 * the name rather than relying on the letter alone.
 */
export function nameTone(change: Pick<Change, "untracked" | "status">): string {
  const badge = badgeOf(change);
  if (badge === "A") return "name-new";
  if (badge === "D") return "name-deleted";
  return "name-modified";
}
