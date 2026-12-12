export function greet(user: User) {
  const label = user.label.trim();
  return `Hello ${label}`;
}
