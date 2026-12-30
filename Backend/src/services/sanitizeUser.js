export function sanitizeUser(user) {
  if (!user) return user;
  const source = typeof user.toJSON === "function" ? user.toJSON() : { ...user };
  const { password: _password, ...safe } = source;
  return safe;
}
