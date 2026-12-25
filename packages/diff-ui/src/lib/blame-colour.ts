/**
 * A colour per author, stable across files and sessions.
 *
 * Blame is read fastest when the eye can follow one person down the gutter, so
 * the hue is derived from the name rather than from the first-seen order — a
 * reopened file keeps the colours it had.
 */
const HUES = [200, 145, 45, 280, 330, 175, 20, 250, 95, 310];

export function colourFor(author: string): string {
  let h = 0;
  for (let i = 0; i < author.length; i += 1) h = (h * 31 + author.charCodeAt(i)) >>> 0;
  const hue = HUES[h % HUES.length];
  return `hsl(${hue} 62% 62%)`;
}

/** The initials shown in the gutter, at most two letters. */
export function initials(author: string): string {
  const parts = author.trim().split(/\s+/).filter(Boolean);
  const first = parts[0]?.[0] ?? "?";
  const second = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + second).toUpperCase();
}
