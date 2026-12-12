function parseJson(text: string) {
  const data = JSON.parse(text);
  if (!Array.isArray(data)) throw new Error('bad');
  return data.map(String);
}
export function load(s: string) {
  return parseJson(s);
}
