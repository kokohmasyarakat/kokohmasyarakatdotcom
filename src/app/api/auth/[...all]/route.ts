import { createAuth, type AuthEnv } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { checkRateLimit, RATE_LIMITED_AUTH_PATHS, rateLimitKeys } from "@/lib/rate-limit";

async function handle(request: Request) {
  const env = (await getEnv()) as AuthEnv;
  const { pathname } = new URL(request.url);

  if (request.method === "POST" && (RATE_LIMITED_AUTH_PATHS as readonly string[]).includes(pathname)) {
    let email: string | null = null;
    try {
      const body = (await request.clone().json()) as { email?: unknown };
      if (typeof body.email === "string") email = body.email;
    } catch {
      // Not JSON: Better Auth will reject it; still limit by IP.
    }
    // Per IP is looser than per email: players at one venue often share a Wi-Fi or mobile IP.
    const [ipKey, ...emailKeys] = rateLimitKeys(pathname, request.headers.get("cf-connecting-ip"), email);
    const ok = (await checkRateLimit(env.AUTH_IP_RATE_LIMIT, [ipKey!])) && (await checkRateLimit(env.AUTH_RATE_LIMIT, emailKeys));
    if (!ok) {
      return Response.json(
        { code: "RATE_LIMITED", message: "Too many attempts. Try again in a minute." },
        { status: 429, headers: { "Retry-After": "60" } },
      );
    }
  }

  return createAuth(env).handler(request);
}

export const GET = handle;
export const POST = handle;
