export function greet(user: User) {
  const name = user.name.trim();
  return `Hello ${name}`;
}
