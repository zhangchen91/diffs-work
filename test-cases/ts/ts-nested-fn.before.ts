function build(items) {
  function entry(it) {
    const key = it.kind + ':' + it.id;
    return { key, it };
  }
  const out = [];
  for (const it of items) {
    out.push(entry(it));
  }
  return out;
}
