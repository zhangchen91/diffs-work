function parseLegacy(s: string) {
  return s.split(',');
}
export function load(s: string) {
  return parseLegacy(s);
}
