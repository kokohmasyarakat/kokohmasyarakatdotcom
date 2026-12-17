import type { DEVICES } from "@/db/schema";

const BOT_RE = /bot|crawl|spider|slurp|preview|facebookexternalhit|headless|lighthouse|pingdom|monitor|curl|wget|python|node-fetch|axios|go-http|java\//i;

export const isBot = (ua: string | null | undefined) => !ua || BOT_RE.test(ua);

export function deviceFromUa(ua: string): (typeof DEVICES)[number] {
  if (/ipad|tablet|(android(?!.*mobile))/i.test(ua)) return "tablet";
  if (/mobi|iphone|ipod|android/i.test(ua)) return "mobile";
  return "desktop";
}

export function browserFromUa(ua: string) {
  if (/instagram/i.test(ua)) return "Instagram";
  if (/fban|fbav/i.test(ua)) return "Facebook";
  if (/tiktok|musical_ly|bytedance/i.test(ua)) return "TikTok";
  if (/edg\//i.test(ua)) return "Edge";
  if (/opr\/|opera/i.test(ua)) return "Opera";
  if (/samsungbrowser/i.test(ua)) return "Samsung Internet";
  if (/firefox|fxios/i.test(ua)) return "Firefox";
  if (/chrome|crios/i.test(ua)) return "Chrome";
  if (/safari/i.test(ua)) return "Safari";
  return "Other";
}

const cut = (v: string | null | undefined, max = 120) => (v ? v.trim().slice(0, max) || null : null);

export type PageHit = {
  path: string;
  referrerHost: string | null;
  utmSource: string | null;
  utmMedium: string | null;
  utmCampaign: string | null;
  utmContent: string | null;
  utmTerm: string | null;
};

/**
 * Turns the beacon's page URL (path and query) and document.referrer into what is stored: the path
 * without its query, UTM tags, and the referring host only (never its path, which can hold personal
 * data). A referrer on the site's own host is dropped. Returns null for a URL that is not a site path.
 */
export function parseHit(url: string, referrer: string | null | undefined, ownHost: string): PageHit | null {
  if (typeof url !== "string" || !url.startsWith("/") || url.startsWith("//")) return null;
  let u: URL;
  try {
    u = new URL(url, "https://x.invalid");
  } catch {
    return null;
  }
  const path = u.pathname.length > 1 ? u.pathname.replace(/\/+$/, "") : "/";
  if (/^\/(api|_next|admin)(\/|$)/.test(path)) return null;
  let referrerHost: string | null = null;
  try {
    if (referrer) referrerHost = new URL(referrer).hostname.replace(/^www\./, "").toLowerCase() || null;
  } catch {
    referrerHost = null;
  }
  if (referrerHost && referrerHost === ownHost.replace(/^www\./, "").toLowerCase()) referrerHost = null;
  const q = u.searchParams;
  return {
    path: path.slice(0, 200),
    referrerHost: cut(referrerHost, 100),
    utmSource: cut(q.get("utm_source"))?.toLowerCase() ?? null,
    utmMedium: cut(q.get("utm_medium"))?.toLowerCase() ?? null,
    utmCampaign: cut(q.get("utm_campaign")),
    utmContent: cut(q.get("utm_content")),
    utmTerm: cut(q.get("utm_term")),
  };
}

/** Where a visit came from, for the Sources report: UTM source, else the referring site, else direct. */
export function sourceOf(e: { utmSource: string | null; referrerHost: string | null }) {
  return e.utmSource ?? e.referrerHost ?? "(direct)";
}

/** A day in WIB as YYYY-MM-DD, used for the daily salt and daily charts. */
export function wibDay(ms: number) {
  return new Date(ms + 7 * 3_600_000).toISOString().slice(0, 10);
}

/** SHA-256 hex of the joined parts, cut to 32 characters. */
export async function hashKey(...parts: string[]) {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(parts.join("|")));
  return [...new Uint8Array(bytes)].map((b) => b.toString(16).padStart(2, "0")).join("").slice(0, 32);
}
