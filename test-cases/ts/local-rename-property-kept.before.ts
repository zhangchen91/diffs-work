export function greet(user: User) {
  const label = user.name.trim();
  log(label);
  return `Hello ${label}`;
}
