import { getCloudflareContext } from "@opennextjs/cloudflare";
import { z } from "zod";
import { createAuth, type AuthEnv } from "@/lib/auth";
import { CONSENT_COOKIE, CONSENT_VERSION, formatConsent, readCookie, RETENTION_DAYS, SESSION_COOKIE, VISITOR_COOKIE } from "@/lib/analytics/consent";
import { insertConsent } from "@/lib/analytics/store";

const input = z.object({ analytics: z.boolean(), marketing: z.boolean() });

/**
 * Records a consent choice (accept, reject, or settings) with its time and policy version, and
 * sets the consent cookie the banner, tracker and pixels read. Withdrawing analytics consent also
 * removes the visitor and session cookies.
 */
export async function POST(request: Request) {
  const parsed = input.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ code: "INVALID" }, { status: 400 });
  const { env } = await getCloudflareContext({ async: true });
  const cookie = request.headers.get("cookie");
  const previous = /^([0-9a-f-]{36})\./.exec(readCookie(cookie, CONSENT_COOKIE) ?? "")?.[1];
  const consent = { id: previous ?? crypto.randomUUID(), version: CONSENT_VERSION, ...parsed.data, at: Date.now() };
  const session = cookie?.includes("session_token") ? await createAuth(env as AuthEnv).api.getSession({ headers: request.headers }).catch(() => null) : null;
  await insertConsent(env.DB, { consentId: consent.id, userId: session?.user.id ?? null, analytics: consent.analytics, marketing: consent.marketing, version: consent.version, at: consent.at }).run();

  const secure = env.AUTH_URL.startsWith("https") ? "; Secure" : "";
  const headers = new Headers();
  // Readable by the page (not HttpOnly) so the banner and pixels know the choice; it holds no personal data.
  headers.append("set-cookie", `${CONSENT_COOKIE}=${formatConsent(consent)}; Path=/; Max-Age=${RETENTION_DAYS * 86400}; SameSite=Lax${secure}`);
  if (!consent.analytics) {
    for (const name of [VISITOR_COOKIE, SESSION_COOKIE]) headers.append("set-cookie", `${name}=; Path=/; Max-Age=0; HttpOnly; SameSite=Lax${secure}`);
  }
  return Response.json({ ok: true, consent: formatConsent(consent) }, { headers });
}
