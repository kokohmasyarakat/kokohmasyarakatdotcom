import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createAuth, type AuthEnv } from "@/lib/auth";
import { CONSENT_COOKIE, parseConsent, readCookie, RETENTION_DAYS, SESSION_COOKIE, SESSION_MINUTES, VISITOR_COOKIE } from "@/lib/analytics/consent";
import { browserFromUa, deviceFromUa, hashKey, isBot, parseHit, wibDay } from "@/lib/analytics/parse";
import { insertEvent, linkVisitor } from "@/lib/analytics/store";
import { checkRateLimit } from "@/lib/rate-limit";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * The page view beacon (sent with navigator.sendBeacon after the page has loaded, so it never
 * slows a page). Without analytics consent it stores only an aggregate row keyed by a salted
 * daily hash; the salt lives two days in KV, so the hash cannot be linked to anyone afterwards.
 * With consent it sets first-party visitor and session cookies and links the visit to the account.
 */
export async function POST(request: Request) {
  const ua = request.headers.get("user-agent");
  if (isBot(ua)) return new Response(null, { status: 204 });
  let body: { u?: unknown; r?: unknown; l?: unknown };
  try {
    const text = await request.text();
    if (text.length > 4000) return new Response(null, { status: 413 });
    body = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  if (!body || typeof body !== "object") return new Response(null, { status: 400 });
  const { env, cf, ctx } = await getCloudflareContext({ async: true });
  // The endpoint is public: cap writes per IP so nobody can flood analytics_events.
  if (!(await checkRateLimit(env.BEACON_RATE_LIMIT, [`beacon:ip:${request.headers.get("cf-connecting-ip") ?? "unknown"}`]))) return new Response(null, { status: 429 });
  const hit = parseHit(String(body.u ?? ""), typeof body.r === "string" ? body.r : null, new URL(env.AUTH_URL).hostname);
  if (!hit) return new Response(null, { status: 204 });

  const now = Date.now();
  const cookie = request.headers.get("cookie");
  const consent = parseConsent(readCookie(cookie, CONSENT_COOKIE));
  const geo = cf as { country?: string; city?: string } | undefined;
  const headers = new Headers();
  const secure = env.AUTH_URL.startsWith("https") ? "; Secure" : "";

  let visitorKey: string, sessionKey: string, visitorId: string | null = null, userId: string | null = null;
  if (consent?.analytics) {
    const vid = readCookie(cookie, VISITOR_COOKIE);
    const sid = readCookie(cookie, SESSION_COOKIE);
    visitorId = vid && UUID.test(vid) ? vid : crypto.randomUUID();
    sessionKey = sid && UUID.test(sid) ? sid : crypto.randomUUID();
    visitorKey = visitorId;
    headers.append("set-cookie", `${VISITOR_COOKIE}=${visitorId}; Path=/; Max-Age=${RETENTION_DAYS * 86400}; HttpOnly; SameSite=Lax${secure}`);
    headers.append("set-cookie", `${SESSION_COOKIE}=${sessionKey}; Path=/; Max-Age=${SESSION_MINUTES * 60}; HttpOnly; SameSite=Lax${secure}`);
    // Only look up the account when a login cookie is present, to keep the beacon cheap.
    if (cookie?.includes("session_token")) {
      const session = await createAuth(env as AuthEnv).api.getSession({ headers: request.headers }).catch(() => null);
      userId = session?.user.id ?? null;
    }
  } else {
    const day = wibDay(now);
    const saltKey = `analytics:salt:${day}`;
    let salt = await env.CACHE.get(saltKey);
    if (!salt) {
      salt = crypto.randomUUID();
      await env.CACHE.put(saltKey, salt, { expirationTtl: 2 * 86400 });
    }
    visitorKey = sessionKey = await hashKey(salt, request.headers.get("cf-connecting-ip") ?? "", ua ?? "");
  }

  const write = async () => {
    await insertEvent(env.DB, {
      ...hit,
      ts: now,
      device: deviceFromUa(ua!),
      browser: browserFromUa(ua!),
      country: geo?.country ?? request.headers.get("cf-ipcountry"),
      // City only with consent: on its own with a daily hash it is still aggregate, but keep it minimal.
      city: consent?.analytics ? (geo?.city ?? null) : null,
      consented: !!consent?.analytics,
      visitorKey,
      sessionKey,
      visitorId,
      userId,
      isLanding: body.l === true,
    }).run();
    if (visitorId && userId) await linkVisitor(env.DB, visitorId, userId, consent?.id ?? null, now);
  };
  ctx.waitUntil(write().catch((e) => console.error("[analytics] write failed", e)));
  return new Response(null, { status: 204, headers });
}
