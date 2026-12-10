/** Only allow same-site relative paths as a post-login destination (no open redirects). */
export const safeNext = (next: string | undefined | null) =>
  next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
