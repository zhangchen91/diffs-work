export function handler(req: Request) {
  const id = req.params.id;
  return db.find(id);
}

export function other() {
  return 1;
}

export function third() {
  return 3;
}
