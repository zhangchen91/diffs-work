/**
 * The panel's own syntax colouring.
 *
 * The panel cannot import the site's `packages/diff-ui/src/lib/highlight.ts`: the site's tests
 * load the extension's panel with Node's type-stripping loader, which resolves only the module's
 * real `.ts` specifiers, and the site path is a build-time convenience that only esbuild resolves.
 * A content script is also supposed to be self-contained. So the same three kinds — comments,
 * strings, keywords — are produced here, from the SAME language table (`@diffs/core-code`), so a
 * keyword is a keyword on both surfaces.
 *
 * The rule the site's highlighter states applies here too: it never changes the text. Concatenating
 * the tokens in order reproduces the input line exactly.
 */
import { detectLanguage, LANGUAGES } from "@diffs/core-code";

export type TokenKind = "comment" | "string" | "keyword";

export interface HighlightToken {
  text: string;
  kind: TokenKind | null;
}

/** Keywords common enough to colour even in a family the table does not know. */
const COMMON = new Set([
  "if", "else", "for", "while", "return", "function", "class", "const", "let", "var",
  "import", "export", "from", "new", "try", "catch", "throw", "switch", "case", "break",
  "continue", "true", "false", "null", "undefined", "async", "await", "yield",
]);

/**
 * Split one line into coloured tokens.
 * @param line the source line
 * @param filename whose extension picks the language
 */
export function highlightPanelLine(line: string, filename: string): HighlightToken[] {
  const ext = (filename.split(".").pop() ?? "").toLowerCase();
  const lang = LANGUAGES[ext] ?? (ext ? null : LANGUAGES.ts) ?? detectLanguage(filename);
  const keywords = new Set(lang?.keywords?.length ? lang.keywords : [...COMMON]);
  const lineComment = (lang?.comments ?? []).find((c) => c !== "/*") ?? null;
  const hasBlock = (lang?.comments ?? []).includes("/*");

  const tokens: HighlightToken[] = [];
  let buf = "";
  let i = 0;
  const flush = (kind: TokenKind | null) => {
    if (buf) {
      tokens.push({ text: buf, kind });
      buf = "";
    }
  };

  while (i < line.length) {
    // line comment swallows the rest
    if (lineComment && line.startsWith(lineComment, i)) {
      flush(null);
      tokens.push({ text: line.slice(i), kind: "comment" });
      return tokens;
    }
    if (hasBlock && line.startsWith("/*", i)) {
      flush(null);
      const end = line.indexOf("*/", i + 2);
      if (end < 0) {
        tokens.push({ text: line.slice(i), kind: "comment" });
        return tokens;
      }
      tokens.push({ text: line.slice(i, end + 2), kind: "comment" });
      i = end + 2;
      continue;
    }
    const c = line[i];
    if (c === '"' || c === "'" || c === "`") {
      flush(null);
      const triple = c !== "`" && line.startsWith(c + c + c, i) ? c + c + c : null;
      const close = triple ?? c;
      let from = i + close.length;
      let end = -1;
      while (from <= line.length) {
        const at = line.indexOf(close, from);
        if (at < 0) break;
        // an escaped quote is not a closer
        let backslashes = 0;
        for (let b = at - 1; b >= 0 && line[b] === "\\"; b -= 1) backslashes += 1;
        if (backslashes % 2 === 0) {
          end = at;
          break;
        }
        from = at + 1;
      }
      if (end < 0) {
        tokens.push({ text: line.slice(i), kind: "string" });
        return tokens;
      }
      tokens.push({ text: line.slice(i, end + close.length), kind: "string" });
      i = end + close.length;
      continue;
    }
    if (/[A-Za-z_$]/.test(c)) {
      let j = i + 1;
      while (j < line.length && /[A-Za-z0-9_$]/.test(line[j])) j += 1;
      const word = line.slice(i, j);
      if (keywords.has(word)) {
        flush(null);
        tokens.push({ text: word, kind: "keyword" });
      } else {
        buf += word;
      }
      i = j;
      continue;
    }
    buf += c;
    i += 1;
  }
  flush(null);
  return tokens;
}

/** The colour of each kind on the panel's dark background. */
export const PANEL_TOKEN_COLOUR: Record<TokenKind, { colour: string; italic?: boolean }> = {
  comment: { colour: "#8b949e", italic: true },
  string: { colour: "#7ee2b8" },
  keyword: { colour: "#8ecdf5" },
};