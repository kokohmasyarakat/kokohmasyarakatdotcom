/** Only allow same-site relative paths as a post-login destination (no open redirects). */
// "/\\evil.com" counts too: browsers read a backslash as a slash, so it becomes "//evil.com".
// Control characters are refused: browsers drop tabs and newlines, so "/\t/evil.com" also becomes "//evil.com".
export const safeNext = (next: string | undefined | null) => (typeof next === "string" && /^\/(?![\/\\])[^\x00-\x1f\x7f]*$/.test(next) ? next : "/");
