function build(items) {
  const out = [];
  for (const it of items) {
    const key = it.kind + ':' + it.id;
    out.push({ key, it });
  }
  return out;
}
