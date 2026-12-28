export function other() {
  return 1;
}

export function third() {
  return 3;
}

export function handler(evt: Event, ctx: Context) {
  ctx.log('received');
  for (const r of evt.records) queue.push(r);
  metrics.count(evt.records.length);
  return { ok: true };
}
