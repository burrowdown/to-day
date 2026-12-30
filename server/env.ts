// Read at the point of use and throw when blank, so a missing variable is a 500
// rather than a session signed with an empty key or an allowlist that matches nothing.
export function env(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
}
