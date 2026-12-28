/**
 * The file-type glyph, copied from the reference client's table.
 *
 * DiffCode draws an SF Symbol per extension and tints it with that family's
 * colour; a tree of identical dots is what this replaces. The symbols are the
 * parts of SF that matter here — a letter in a rounded square for a language, a
 * brace pair for JSON, a terminal for a shell — drawn as inline SVG so the
 * desktop app needs no icon font and the website gets the same glyphs.
 *
 * The table is the reference client's, entry for entry, including the colours:
 * an existing user of that app should recognise every row.
 */

interface Glyph {
  /** The drawing, in a 16×16 box. */
  path: string;
  /** The family colour, as `0xRRGGBB`. */
  colour: number;
  /** Optional fill rule override for shapes with holes. */
  evenOdd?: boolean;
  /** A letter drawn inside the square, for `<letter>.square.fill`. */
  letter?: string;
}

/** A letter in a rounded square, which is what SF's `<letter>.square.fill` is. */
function letterSquare(letter: string): string {
  // The letter is drawn as text in the component, not as a path, so this returns
  // only the square; the caller overlays the letter.
  return "M3 1.5h10a1.5 1.5 0 0 1 1.5 1.5v10a1.5 1.5 0 0 1-1.5 1.5H3A1.5 1.5 0 0 1 1.5 13V3A1.5 1.5 0 0 1 3 1.5Z";
}

const SQUARE = letterSquare("");
const DOC = "M4 1.5h5L13 5.5v9a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1v-12a1 1 0 0 1 1-1Zm5 .5v4h4";
const BRACES = "M6 2c-1.5 0-2 1-2 2.5S3.5 7 2.5 7v2c1 0 1.5.5 1.5 2.5S4.5 14 6 14M10 2c1.5 0 2 1 2 2.5S12.5 7 13.5 7v2c-1 0-1.5.5-1.5 2.5S11.5 14 10 14";
const TAG = "M2 3.5h5l7 4.5-7 4.5H2v-9Z";
const LIST = "M2 4h1M5 4h9M2 8h1M5 8h9M2 12h1M5 12h9";
const GEAR =
  "M8 5.8A2.2 2.2 0 1 0 8 10.2 2.2 2.2 0 0 0 8 5.8Zm5.5 3.4-.9.6.3 1-.8.8-1-.3-.6.9h-1.1l-.6-.9-1 .3-.8-.8.3-1-.9-.6V8.1l.9-.6-.3-1 .8-.8 1 .3.6-.9h1.1l.6.9 1-.3.8.8-.3 1 .9.6v1.1Z";
const TERMINAL = "M2 3h12v10H2V3Zm2.5 3 2 2-2 2M8 10h4";
const HASH = "M6 2.5 4.8 13.5M11 2.5 9.8 13.5M2.5 6h11M2 10h11";
const PHOTO = "M2 3.5h12v9H2v-9Zm2.5 2a1 1 0 1 0 0 2 1 1 0 0 0 0-2ZM13 11 9.5 7 6 11";
const CYLINDER = "M8 2c3 0 5 .9 5 2s-2 2-5 2-5-.9-5-2 2-2 5-2Zm-5 2v8c0 1.1 2 2 5 2s5-.9 5-2V4";
const LOCK = "M4.5 7V5a3.5 3.5 0 0 1 7 0v2M3.5 7h9v6.5h-9V7Z";
const RICHTEXT = "M3 2.5h10v11H3v-11Zm2 2h6M5 7h6M5 9.5h4";

const TABLE: Record<string, Glyph> = {
  kt: { path: SQUARE, colour: 0x8b6cf6, letter: "K" },
  kts: { path: SQUARE, colour: 0x8b6cf6, letter: "K" },
  java: { path: SQUARE, colour: 0xe8833a, letter: "J" },
  swift: { path: "M3 2h10l-2 12H5L3 2Z", colour: 0xf05138 },
  xml: { path: TAG, colour: 0xe0914a },
  html: { path: TAG, colour: 0xe0714a },
  json: { path: BRACES, colour: 0xd9a520 },
  yaml: { path: LIST, colour: 0xc9566b },
  yml: { path: LIST, colour: 0xc9566b },
  gradle: { path: GEAR, colour: 0x3ba99c },
  properties: { path: GEAR, colour: 0x8c93a1 },
  toml: { path: GEAR, colour: 0x8c93a1 },
  md: { path: LIST, colour: 0x4c9fe8 },
  txt: { path: LIST, colour: 0x8c93a1 },
  js: { path: SQUARE, colour: 0xe2c12e, letter: "J" },
  ts: { path: SQUARE, colour: 0x3d8fd9, letter: "T" },
  tsx: { path: SQUARE, colour: 0x3d8fd9, letter: "T" },
  jsx: { path: SQUARE, colour: 0xe2c12e, letter: "J" },
  py: { path: SQUARE, colour: 0x4bb8be, letter: "P" },
  go: { path: SQUARE, colour: 0x2ab3cf, letter: "G" },
  rs: { path: SQUARE, colour: 0xd9773a, letter: "R" },
  c: { path: SQUARE, colour: 0x5a8fd6, letter: "C" },
  h: { path: SQUARE, colour: 0x8d6fd1, letter: "H" },
  cpp: { path: SQUARE, colour: 0x5a8fd6, letter: "C" },
  cc: { path: SQUARE, colour: 0x5a8fd6, letter: "C" },
  m: { path: SQUARE, colour: 0x5a8fd6, letter: "M" },
  mm: { path: SQUARE, colour: 0x5a8fd6, letter: "M" },
  dart: { path: SQUARE, colour: 0x2cb7f6, letter: "D" },
  sh: { path: TERMINAL, colour: 0x6fbf73 },
  css: { path: HASH, colour: 0x4c9fe8 },
  scss: { path: HASH, colour: 0xcf649a },
  sql: { path: CYLINDER, colour: 0xd9a520 },
  png: { path: PHOTO, colour: 0xb46bd6 },
  jpg: { path: PHOTO, colour: 0xb46bd6 },
  jpeg: { path: PHOTO, colour: 0xb46bd6 },
  webp: { path: PHOTO, colour: 0xb46bd6 },
  gif: { path: PHOTO, colour: 0xb46bd6 },
  svg: { path: PHOTO, colour: 0xe0914a },
  pdf: { path: RICHTEXT, colour: 0xe5534b },
  lock: { path: LOCK, colour: 0x8c93a1 },
  proto: { path: SQUARE, colour: 0x3ba99c, letter: "P" },
  rb: { path: SQUARE, colour: 0xcc342d, letter: "R" },
  php: { path: SQUARE, colour: 0x7377ad, letter: "P" },
  docx: { path: DOC, colour: 0x2b579a },
  xlsx: { path: DOC, colour: 0x217346 },
  pptx: { path: DOC, colour: 0xd24726 },
};

const BY_NAME: Record<string, Glyph> = {
  ".gitignore": { path: LIST, colour: 0xc9566b },
  ".gitattributes": { path: LIST, colour: 0xc9566b },
  ".env": { path: GEAR, colour: 0x8c93a1 },
  ".envrc": { path: TERMINAL, colour: 0x6fbf73 },
  ".nvmrc": { path: TERMINAL, colour: 0x6fbf73 },
  ".dockerignore": { path: LIST, colour: 0x4c9fe8 },
  license: { path: DOC, colour: 0x8c93a1 },
  "license.md": { path: DOC, colour: 0x8c93a1 },
  readme: { path: DOC, colour: 0x8c93a1 },
  "readme.md": { path: DOC, colour: 0x4c9fe8 },
  makefile: { path: GEAR, colour: 0x3ba99c },
  dockerfile: { path: GEAR, colour: 0x4c9fe8 },
};

const FALLBACK: Glyph = { path: DOC, colour: 0x8c93a1 };
const FOLDER_COLOUR = 0x7c9ccb;

function hex(n: number): string {
  return `#${n.toString(16).padStart(6, "0")}`;
}

/** The folder glyph, the same blue the reference client uses. */
export function FolderIcon({ size = 12 }: { size?: number }): React.ReactElement {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="file-icon">
      <path
        d="M1.5 4.2c0-.7.6-1.2 1.2-1.2h3.4l1.4 1.6h5.8c.7 0 1.2.5 1.2 1.2v6.4c0 .7-.5 1.3-1.2 1.3H2.7c-.7 0-1.2-.6-1.2-1.3V4.2Z"
        fill={hex(FOLDER_COLOUR)}
      />
    </svg>
  );
}

/**
 * One file's glyph, by extension.
 *
 * The letter for a language is drawn as text inside the rounded square, which is
 * how SF's `<letter>.square.fill` renders and keeps the table short.
 */
export function FileTypeIcon({
  name,
  size = 13,
}: {
  name: string;
  size?: number;
}): React.ReactElement {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  const lower = name.toLowerCase();
  const glyph = BY_NAME[lower] ?? (lower.includes(".") ? TABLE[ext] : undefined) ?? FALLBACK;
  const stroke = glyph.path.startsWith("M") && !glyph.letter;

  return (
    <svg width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" className="file-icon">
      {glyph.letter ? (
        <>
          <path d={glyph.path} fill={hex(glyph.colour)} />
          <text
            x="8"
            y="11.4"
            textAnchor="middle"
            fontSize="8.5"
            fontWeight="700"
            fill="#0b0f14"
            fontFamily="ui-rounded, system-ui, sans-serif"
          >
            {glyph.letter}
          </text>
        </>
      ) : stroke ? (
        <path
          d={glyph.path}
          fill="none"
          stroke={hex(glyph.colour)}
          strokeWidth="1.3"
          strokeLinecap="round"
          strokeLinejoin="round"
          fillRule={glyph.evenOdd ? "evenodd" : "nonzero"}
        />
      ) : (
        <path
          d={glyph.path}
          fill={hex(glyph.colour)}
          stroke={hex(glyph.colour)}
          strokeWidth="1"
          strokeLinejoin="round"
          fillRule={glyph.evenOdd ? "evenodd" : "nonzero"}
        />
      )}
    </svg>
  );
}
