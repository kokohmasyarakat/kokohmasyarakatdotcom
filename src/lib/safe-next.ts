/** Only allow same-site relative paths as a post-login destination (no open redirects). */
// "/\\evil.com" counts too: browsers read a backslash as a slash, so it becomes "//evil.com".
export const safeNext = (next: string | undefined | null) => (next && /^\/(?![\/\\])/.test(next) ? next : "/");
