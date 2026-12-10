/** Auth endpoints that are rate limited per IP and per email (BRIEF 5.1). */
export const RATE_LIMITED_AUTH_PATHS = [
  "/api/auth/sign-in/email",
  "/api/auth/sign-up/email",
  "/api/auth/request-password-reset",
] as const;

export function rateLimitKeys(pathname: string, ip: string | null, email: string | null) {
  const keys = [`${pathname}:ip:${ip ?? "unknown"}`];
  if (email) keys.push(`${pathname}:email:${email.trim().toLowerCase()}`);
  return keys;
}

type Limiter = { limit(options: { key: string }): Promise<{ success: boolean }> };

/** True when every key is still under its limit. Missing binding (some local tools) fails open with a warning. */
export async function checkRateLimit(limiter: Limiter | undefined, keys: string[]) {
  if (!limiter) {
    console.warn("[rate-limit] AUTH_RATE_LIMIT binding missing; not limiting");
    return true;
  }
  for (const key of keys) {
    const { success } = await limiter.limit({ key });
    if (!success) return false;
  }
  return true;
}
