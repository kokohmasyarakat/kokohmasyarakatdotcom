import { z } from "zod";

// Admin settings stored in site_settings, one JSON value per key, each checked with Zod on read so a
// bad row can never break a page. Secrets (Meta Conversions API token, Search Console service
// account) are Worker secrets, never stored here.

const id = (re: RegExp) => z.string().trim().max(40).refine((v) => v === "" || re.test(v), "invalid").default("");

export const trackingSettings = z.object({
  metaPixelId: id(/^\d{5,20}$/),
  ga4Id: id(/^G-[A-Z0-9]{4,15}$/),
  googleAdsId: id(/^AW-\d{5,15}$/),
  /** The conversion label of the Google Ads "sign up" and "tournament entry" conversions, if any. */
  googleAdsSignupLabel: z.string().trim().max(60).default(""),
  googleAdsEntryLabel: z.string().trim().max(60).default(""),
  tiktokPixelId: id(/^[A-Z0-9]{10,30}$/),
});
export type TrackingSettings = z.infer<typeof trackingSettings>;

export const searchConsoleSettings = z.object({
  /** The content of Google's HTML tag verification, e.g. "abc123…" from <meta name="google-site-verification" content="abc123…">. */
  verification: z.string().trim().max(100).refine((v) => v === "" || /^[\w-]{10,100}$/.test(v), "invalid").default(""),
  /** The property as Search Console names it: "sc-domain:kokohmasyarakat.com" or "https://kokohmasyarakat.com/". */
  property: z.string().trim().max(200).default(""),
});
export type SearchConsoleSettings = z.infer<typeof searchConsoleSettings>;

export const seoSettings = z.object({
  /** Words the home page title should contain, such as the game's name. */
  primaryKeyword: z.string().trim().max(80).default(""),
  /** Organization profiles for schema.org sameAs (Instagram, TikTok …), one per line. */
  sameAs: z.array(z.string().url()).max(10).default([]),
  contactEmail: z.union([z.literal(""), z.string().email()]).default(""),
});
export type SeoSettings = z.infer<typeof seoSettings>;

export const SETTINGS = { tracking: trackingSettings, searchConsole: searchConsoleSettings, seo: seoSettings } as const;
export type SettingKey = keyof typeof SETTINGS;

export async function getSetting<K extends SettingKey>(d1: D1Database, key: K): Promise<z.infer<(typeof SETTINGS)[K]>> {
  const schema = SETTINGS[key] as unknown as z.ZodType<z.infer<(typeof SETTINGS)[K]>>;
  try {
    const row = await d1.prepare("SELECT value FROM site_settings WHERE key = ?1").bind(key).first<{ value: string }>();
    const r = schema.safeParse(row ? JSON.parse(row.value) : {});
    if (r.success) return r.data;
  } catch (e) {
    console.warn(`[settings] ${key} unavailable`, e);
  }
  return schema.parse({});
}

export function putSettingStatement(d1: D1Database, key: string, value: unknown) {
  return d1
    .prepare("INSERT INTO site_settings (key, value, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(key, JSON.stringify(value), Date.now());
}

export async function getJson<T>(d1: D1Database, key: string): Promise<{ value: T; updatedAt: number } | null> {
  const row = await d1.prepare("SELECT value, updated_at FROM site_settings WHERE key = ?1").bind(key).first<{ value: string; updated_at: number }>();
  return row ? { value: JSON.parse(row.value) as T, updatedAt: row.updated_at } : null;
}
