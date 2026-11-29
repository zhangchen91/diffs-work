/**
 * How a syntax token is coloured, in one place for both surfaces.
 *
 * The site draws a token by name (`text-slate-300`, `text-emerald-300/80`) because it has Tailwind;
 * the DSH plugin draws it by class (`dsw-hl-keyword`) because the host has no Tailwind. The two were
 * therefore separate, and a colour change on one side silently left the other behind.
 *
 * This file is the single mapping. Each entry names the token kind and the CSS custom property the
 * colour resolves to, so a surface translates it into whatever that surface paints with — and a
 * token kind that gains a colour is added here once.
 */

/** The token kinds the highlighter emits. `null` means "leave the default colour". */
export type TokenKind = "comment" | "string" | "keyword";

/** One kind's styling, expressed as a theme variable plus a fallback. */
export interface TokenColour {
  /** The CSS custom property a surface should use, if it has one. */
  readonly variable: string;
  /** The colour to use when the surface has no such variable (the site's dark palette). */
  readonly fallback: string;
  /** The colour on a DARK panel, where `fallback` would disappear. Empty when one value suits both. */
  readonly darkFallback: string;
  /** Whether the kind is drawn in italics (comments are). */
  readonly italic: boolean;
  /** The Tailwind classes the website paints this kind with. */
  readonly siteClass: string;
}

/**
 * The colours, keyed by token kind.
 *
 * The variables follow DSH's host tokens, because they are the ones a plugin can rely on being
 * present; the site maps the same names to its own theme in `globals.css`.
 */
export const TOKEN_COLOURS: Readonly<Record<TokenKind, TokenColour>> = {
  // Fallbacks chosen for a LIGHT panel: the host's variables are absent in the DSH card, so these
  // are the colours a reader actually sees there. The earlier values (#8b949e / #7ee2b8 / #8ecdf5)
  // were the dark-theme palette, and on the card's white background they were roughly 2:1 — the code
  // was there and could not be read. These are the same hues, darkened until text on white clears
  // 4.5:1.
  comment: { variable: "--dsw-alias-label-tertiary", fallback: "#5c6470", darkFallback: "", italic: true, siteClass: "text-slate-500 italic" },
  // The host has no token for syntax hues — its palette is UI chrome, not code. These two carry no
  // variable on purpose: a name that resolves nowhere is worse than none, because the fallback looks
  // like a decision when it is really the only value ever used. Both are chosen to read on the
  // card's light panel; the dark theme needs its own pair and does not have one yet.
  string: { variable: "", fallback: "#0f7a52", darkFallback: "#7ee2b8", italic: false, siteClass: "text-emerald-300/80" },
  keyword: { variable: "", fallback: "#0a5fa8", darkFallback: "#8ecdf5", italic: false, siteClass: "text-sky-300/90" },
};

/**
 * One declaration for a token kind, for a surface that writes plain CSS.
 * @param kind - the token kind.
 * @returns a CSS declaration body (`color: …; font-style: …`).
 */
export function tokenDeclaration(kind: TokenKind): string {
  const colour = TOKEN_COLOURS[kind];
  const value = colour.variable === "" ? colour.fallback : `var(${colour.variable},${colour.fallback})`;
  return `color:${value}` + (colour.italic ? ";font-style:italic" : "");
}

/**
 * The same declaration for the host's dark theme.
 *
 * The host flips the panel background with `body[data-ds-dark-theme]`; a syntax hue chosen to read on
 * white (#0a5fa8) is nearly invisible on #151517, and vice versa. Kinds without a `darkFallback`
 * inherit from a host variable that already follows the theme, so nothing is emitted for them.
 * @param kind - the token kind.
 * @returns a CSS declaration body, or an empty string when the light value also suits the dark panel.
 */
export function darkTokenDeclaration(kind: TokenKind): string {
  const colour = TOKEN_COLOURS[kind];
  if (colour.darkFallback === "") return "";
  return `color:${colour.darkFallback}` + (colour.italic ? ";font-style:italic" : "");
}
