import "server-only";
import type { AuthEnv } from "@/lib/auth";
import { googleEnabled } from "@/lib/auth";
import { getEnv } from "@/lib/env";

/** Public settings the auth forms need: the Turnstile site key and whether Google sign-in is configured. */
export async function authPageProps() {
  const env = (await getEnv()) as AuthEnv;
  return { siteKey: env.TURNSTILE_SITE_KEY, google: googleEnabled(env) };
}
