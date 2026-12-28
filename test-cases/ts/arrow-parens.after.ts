export function ids(items: Item[]) {
  return items.map((x) => x.id).filter((id) => !!id);
}
