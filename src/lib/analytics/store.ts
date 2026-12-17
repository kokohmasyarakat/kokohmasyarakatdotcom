// Writes and deletes for first-party analytics and consent. Plain D1 (like registration.ts) so the
// cron handler and the integration tests can run it without a Next.js request. Times are Unix ms.
import { eq, inArray, or } from "drizzle-orm";
import type { Db } from "@/db";
import { analyticsEvents, consents, visitorLinks } from "@/db/schema";
import { RETENTION_DAYS } from "./consent";
import type { PageHit } from "./parse";

export type EventRow = PageHit & {
  ts: number;
  type?: string;
  device: string | null;
  browser: string | null;
  country: string | null;
  city: string | null;
  consented: boolean;
  visitorKey: string;
  sessionKey: string;
  visitorId: string | null;
  userId: string | null;
  isLanding: boolean;
};

export function insertEvent(d1: D1Database, e: EventRow) {
  return d1
    .prepare(
      `INSERT INTO analytics_events (id, ts, type, path, referrer_host, utm_source, utm_medium, utm_campaign, utm_content, utm_term,
         device, browser, country, city, consented, visitor_key, session_key, visitor_id, user_id, is_landing)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)`,
    )
    .bind(
      crypto.randomUUID(), e.ts, e.type ?? "pageview", e.path, e.referrerHost, e.utmSource, e.utmMedium, e.utmCampaign, e.utmContent, e.utmTerm,
      e.device, e.browser, e.country, e.city, e.consented ? 1 : 0, e.visitorKey, e.sessionKey, e.visitorId, e.userId, e.isLanding ? 1 : 0,
    );
}

/**
 * Links a consented visitor id to the account that signed in on it. The first time only, the
 * visitor's earlier anonymous-to-us (but consented) history and consent records get the user id.
 */
export async function linkVisitor(d1: D1Database, visitorId: string, userId: string, consentId: string | null, now: number) {
  const r = await d1.prepare("INSERT INTO visitor_links (visitor_id, user_id, created_at) VALUES (?1, ?2, ?3) ON CONFLICT DO NOTHING").bind(visitorId, userId, now).run();
  if (!r.meta.changes) return false;
  await d1.batch([
    d1.prepare("UPDATE analytics_events SET user_id = ?2 WHERE visitor_id = ?1 AND user_id IS NULL").bind(visitorId, userId),
    d1.prepare("UPDATE consents SET user_id = ?2 WHERE consent_id = ?1 AND user_id IS NULL").bind(consentId ?? "", userId),
  ]);
  return true;
}

export function insertConsent(d1: D1Database, c: { consentId: string; userId: string | null; analytics: boolean; marketing: boolean; version: string; at: number }) {
  return d1
    .prepare("INSERT INTO consents (id, consent_id, user_id, analytics, marketing, version, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)")
    .bind(crypto.randomUUID(), c.consentId, c.userId, c.analytics ? 1 : 0, c.marketing ? 1 : 0, c.version, c.at);
}

/** The player's newest consent choice, or null if they never chose while signed in. */
export async function latestConsent(d1: D1Database, userId: string) {
  return d1
    .prepare("SELECT analytics, marketing, version, created_at AS at FROM consents WHERE user_id = ?1 ORDER BY created_at DESC LIMIT 1")
    .bind(userId)
    .first<{ analytics: number; marketing: number; version: string; at: number }>();
}

/** Drizzle deletes that remove a person's tracking data; run them in the account deletion batch. */
export function deleteTrackingQueries(db: Db, userId: string) {
  const linked = db.select({ v: visitorLinks.visitorId }).from(visitorLinks).where(eq(visitorLinks.userId, userId));
  return [
    db.delete(analyticsEvents).where(or(eq(analyticsEvents.userId, userId), inArray(analyticsEvents.visitorId, linked))),
    db.delete(visitorLinks).where(eq(visitorLinks.userId, userId)),
    db.delete(consents).where(eq(consents.userId, userId)),
  ] as const;
}

/** Everything tracked about one account, for the player's own data export and the admin's. */
export async function trackingDataFor(d1: D1Database, userId: string) {
  const [consents, visitors, events] = await Promise.all([
    d1.prepare("SELECT analytics, marketing, version, created_at FROM consents WHERE user_id = ?1 ORDER BY created_at").bind(userId).all(),
    d1.prepare("SELECT visitor_id, created_at FROM visitor_links WHERE user_id = ?1").bind(userId).all(),
    d1
      .prepare(
        `SELECT ts, type, path, referrer_host, utm_source, utm_medium, utm_campaign, utm_content, utm_term, device, browser, country, city
         FROM analytics_events WHERE user_id = ?1 ORDER BY ts`,
      )
      .bind(userId)
      .all(),
  ]);
  return { consents: consents.results, linkedBrowsers: visitors.results, pageViews: events.results };
}

/**
 * Retention (run by the cron): page views older than 13 months go, and so do consent records of
 * visitors who never signed in (their cookie has expired by then). Returns the rows deleted.
 */
export async function cleanupAnalytics(d1: D1Database, now: number) {
  const before = now - RETENTION_DAYS * 86_400_000;
  const [a, b] = await d1.batch([
    d1.prepare("DELETE FROM analytics_events WHERE ts < ?1").bind(before),
    d1.prepare("DELETE FROM consents WHERE user_id IS NULL AND created_at < ?1").bind(before),
  ]);
  return (a?.meta.changes ?? 0) + (b?.meta.changes ?? 0);
}
