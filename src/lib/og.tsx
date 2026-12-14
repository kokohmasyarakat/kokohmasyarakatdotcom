import { ImageResponse } from "next/og";
import { getEnv, getExecutionContext } from "@/lib/env";
import { BRAND_COLOR, SITE_NAME } from "@/lib/seo";

/**
 * Open Graph images (link previews on WhatsApp, Facebook, X, LinkedIn, Telegram, Slack, Discord).
 * 1200x630 PNG, drawn with next/og. Fonts are static assets, so they add nothing to the Worker size.
 * Rendered images are kept in the Cloudflare cache under a key that changes with the data,
 * so each image is drawn once per data change and location instead of on every crawler visit.
 */
export const OG_SIZE = { width: 1200, height: 630 };
export const OG_CONTENT_TYPE = "image/png";
/** Bump to redraw every cached image after a design change. */
const OG_DESIGN_VERSION = "3";

type Font = { name: string; data: ArrayBuffer; weight: 400 | 700; style: "normal" };
let fontsPromise: Promise<Font[]> | null = null;

async function loadFont(path: string): Promise<ArrayBuffer> {
  const env = await getEnv();
  // Deployed: read from the Worker's static assets. Local dev: the dev server serves public/.
  if (env.ASSETS) {
    const res = await env.ASSETS.fetch(new Request(new URL(path, "https://assets.local"))).catch(() => null);
    if (res?.ok) return res.arrayBuffer();
  }
  const res = await fetch(new URL(path, env.AUTH_URL));
  if (!res.ok) throw new Error(`OG font ${path} could not be loaded (${res.status})`);
  return res.arrayBuffer();
}

function fonts() {
  fontsPromise ??= Promise.all([loadFont("/fonts/og/Inter-Regular.woff"), loadFont("/fonts/og/Inter-Bold.woff")])
    .then(([regular, bold]): Font[] => [
      { name: "Inter", data: regular, weight: 400, style: "normal" },
      { name: "Inter", data: bold, weight: 700, style: "normal" },
    ])
    .catch((e) => {
      fontsPromise = null;
      throw e;
    });
  return fontsPromise;
}

export type OgCardProps = {
  /** Small line above the title, e.g. "TURNAMEN · SERI 2026". */
  kicker: string;
  title: string;
  /** Up to three short facts under the title (date, place, spots). */
  lines?: string[];
  /** Up to four number tiles (points, wins). */
  stats?: { label: string; value: string }[];
  /** A pill in the top right corner, e.g. the tournament status. */
  badge?: { text: string; tone?: "brand" | "muted" | "success" };
};

const BADGE_COLORS = { brand: BRAND_COLOR, muted: "#57534e", success: "#15803d" } as const;

function titleSize(title: string) {
  if (title.length <= 20) return 84;
  if (title.length <= 34) return 68;
  if (title.length <= 60) return 56;
  return 46;
}

function OgCard({ kicker, title, lines = [], stats = [], badge }: OgCardProps) {
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", position: "relative", background: "#1c1917", color: "#ffffff", fontFamily: "Inter" }}>
      <div style={{ position: "absolute", right: -180, top: -200, width: 620, height: 620, borderRadius: 9999, background: BRAND_COLOR, opacity: 0.22 }} />
      <div style={{ position: "absolute", right: 60, bottom: -260, width: 420, height: 420, borderRadius: 9999, border: `48px solid ${BRAND_COLOR}`, opacity: 0.12 }} />
      <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 18, background: BRAND_COLOR }} />
      <div style={{ display: "flex", flexDirection: "column", width: "100%", height: "100%", padding: "56px 72px 52px 90px" }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <div style={{ display: "flex", alignItems: "center" }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 60, height: 60, borderRadius: 14, background: BRAND_COLOR, fontSize: 28, fontWeight: 700, letterSpacing: -1 }}>KM</div>
            <div style={{ display: "flex", marginLeft: 18, fontSize: 32, fontWeight: 700 }}>{SITE_NAME}</div>
          </div>
          {badge && (
            <div style={{ display: "flex", padding: "10px 24px", borderRadius: 9999, background: BADGE_COLORS[badge.tone ?? "brand"], fontSize: 26, fontWeight: 700 }}>{badge.text}</div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", flexGrow: 1, justifyContent: "center", paddingTop: 12 }}>
          <div style={{ display: "flex", fontSize: 26, fontWeight: 700, color: "#fca5a5", letterSpacing: 3, textTransform: "uppercase" }}>{kicker}</div>
          <div style={{ display: "block", marginTop: 14, fontSize: titleSize(title), fontWeight: 700, lineHeight: 1.08, letterSpacing: -1.5, maxWidth: 1000, lineClamp: 2 }}>{title}</div>
          {lines.slice(0, 3).map((line) => (
            <div key={line} style={{ display: "block", marginTop: 14, fontSize: 30, color: "#d6d3d1", maxWidth: 1000, lineClamp: 1 }}>{line}</div>
          ))}
        </div>

        {stats.length > 0 && (
          <div style={{ display: "flex", marginBottom: 26 }}>
            {stats.slice(0, 4).map((s) => (
              <div key={s.label} style={{ display: "flex", flexDirection: "column", marginRight: 20, padding: "16px 28px", borderRadius: 18, background: "#292524", minWidth: 190 }}>
                <div style={{ display: "flex", fontSize: 46, fontWeight: 700 }}>{s.value}</div>
                <div style={{ display: "flex", fontSize: 22, color: "#a8a29e", marginTop: 2 }}>{s.label}</div>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", fontSize: 24, color: "#a8a29e" }}>kokohmasyarakat.com</div>
      </div>
    </div>
  );
}

async function sha256(text: string) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Draws a card. The cache key is a hash of everything drawn, so a change in the data draws a new image. */
export async function ogImage(props: OgCardProps): Promise<Response> {
  const env = await getEnv();
  const cacheKey = `v${OG_DESIGN_VERSION}-${await sha256(JSON.stringify(props))}`;
  const cache = (globalThis as { caches?: { default?: Cache } }).caches?.default;
  const key = new Request(new URL(`/__og-cache/${encodeURIComponent(cacheKey)}`, env.AUTH_URL));
  const headers = { "content-type": OG_CONTENT_TYPE, "cache-control": "public, max-age=3600, s-maxage=86400" };

  if (cache) {
    const hit = await cache.match(key).catch(() => undefined);
    if (hit) return new Response(hit.body, { headers: { ...headers, "x-og-cache": "hit" } });
  }

  const image = new ImageResponse(<OgCard {...props} />, { ...OG_SIZE, fonts: await fonts() });
  const png = await image.arrayBuffer();
  if (cache) {
    const put = cache.put(key, new Response(png, { headers })).catch((e) => console.warn("[og] cache put failed", e));
    (await getExecutionContext()).waitUntil(put);
  }
  return new Response(png, { headers: { ...headers, "x-og-cache": "miss" } });
}

