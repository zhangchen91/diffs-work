export function greet(user: User) {
  const name = user.name.trim();
  log(name);
  return `Hello ${name}`;
}
