// Meta Conversions API: the server-side copy of a conversion, sent only for players whose newest
// consent includes marketing. Shares event_id with the browser pixel so Meta counts it once.
import { hashKey } from "./parse";
import { latestConsent } from "./store";
import { getSetting } from "@/lib/settings";

const sha256 = async (v: string) => {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(v));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("");
};

export async function metaEventPayload(e: { name: string; eventId: string; url: string; email: string; userId: string; userAgent: string | null; fbp: string | null; fbc: string | null; now: number }) {
  return {
    data: [
      {
        event_name: e.name,
        event_time: Math.floor(e.now / 1000),
        event_id: e.eventId,
        action_source: "website",
        event_source_url: e.url,
        user_data: {
          em: [await sha256(e.email.trim().toLowerCase())],
          external_id: [await sha256(e.userId)],
          ...(e.userAgent ? { client_user_agent: e.userAgent } : {}),
          ...(e.fbp ? { fbp: e.fbp } : {}),
          ...(e.fbc ? { fbc: e.fbc } : {}),
        },
      },
    ],
  };
}

export async function sendMetaEvent(
  env: { DB: D1Database; META_CAPI_TOKEN?: string },
  e: Omit<Parameters<typeof metaEventPayload>[0], "now">,
  fetcher: typeof fetch = fetch,
) {
  if (!env.META_CAPI_TOKEN) return "no_token";
  const [settings, consent] = await Promise.all([getSetting(env.DB, "tracking"), latestConsent(env.DB, e.userId)]);
  if (!settings.metaPixelId) return "no_pixel";
  if (!consent?.marketing) return "no_consent";
  const res = await fetcher(`https://graph.facebook.com/v21.0/${settings.metaPixelId}/events?access_token=${encodeURIComponent(env.META_CAPI_TOKEN)}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(await metaEventPayload({ ...e, now: Date.now() })),
  });
  if (!res.ok) console.warn("[capi] Meta refused the event", res.status, await res.text().catch(() => ""));
  return res.ok ? "sent" : "failed";
}

export const entryEventId = (registrationId: string) => hashKey("entry", registrationId);
