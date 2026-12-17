import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createDb } from "@/db";
import { audienceMembers, exportable } from "@/lib/analytics/audiences";
import { breakdown, funnel, overview, tournamentPerformance, userActivity } from "@/lib/analytics/reports";
import { cleanupAnalytics, deleteTrackingQueries, insertConsent, insertEvent, latestConsent, linkVisitor, trackingDataFor, type EventRow } from "@/lib/analytics/store";
import { freshD1 } from "./d1";

let d1: D1Database;
let close: () => Promise<void>;
const now = Date.UTC(2027, 0, 15, 5, 0);
const DAY = 86_400_000;

const ev = (o: Partial<EventRow>): EventRow => ({
  path: "/", referrerHost: null, utmSource: null, utmMedium: null, utmCampaign: null, utmContent: null, utmTerm: null,
  ts: now - 1000, device: "mobile", browser: "Chrome", country: "ID", city: null, consented: false,
  visitorKey: "anon1", sessionKey: "anon1", visitorId: null, userId: null, isLanding: false, ...o,
});

beforeAll(async () => {
  ({ d1, close } = await freshD1(6));
  const t = (id: string, status: string) =>
    d1.prepare(`INSERT INTO tournaments (id, name, slug, starts_at, status, points_multiplier, is_online, waitlist_enabled, requires_approval, created_at, updated_at)
                VALUES (?1, ?1, ?1, ?2, ?3, 100, 0, 1, 0, 0, 0)`).bind(id, now + 5 * DAY, status);
  const r = (tid: string, uid: string, created: number, status = "confirmed") =>
    d1.prepare("INSERT INTO registrations (id, tournament_id, user_id, status, payment_status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, 'not_required', ?5, 0)").bind(crypto.randomUUID(), tid, uid, status, created);
  await d1.batch([
    t("open-cup", "registration_open"),
    t("old-cup", "completed"),
    r("old-cup", "u1", now - 60 * DAY),
    r("open-cup", "u2", now - 2 * DAY),
    d1.prepare("UPDATE users SET created_at = ?1").bind(now - 3 * DAY),
    d1.prepare("UPDATE users SET email = 'walkin+x@walkin.invalid' WHERE id = 'u5'"),
    d1.prepare("INSERT INTO results (id, tournament_id, user_id, place, created_at, updated_at) VALUES ('r1', 'old-cup', 'u1', 1, 0, 0)"),
  ]);
  // Three anonymous page views by two people (one from Instagram with UTM), one consented visitor.
  await d1.batch([
    insertEvent(d1, ev({ path: "/", referrerHost: "instagram.com", utmSource: "instagram", utmCampaign: "dec", isLanding: true })),
    insertEvent(d1, ev({ path: "/tournaments/open-cup" })),
    insertEvent(d1, ev({ visitorKey: "anon2", sessionKey: "anon2", path: "/tournaments/open-cup", device: "desktop", isLanding: true })),
    insertEvent(d1, ev({ consented: true, visitorKey: "v-u0", sessionKey: "s1", visitorId: "v-u0", path: "/tournaments/open-cup", referrerHost: "google.com", isLanding: true })),
    insertConsent(d1, { consentId: "c-u0", userId: null, analytics: true, marketing: true, version: "x", at: now - 5000 }),
  ]);
}, 60_000);
afterAll(async () => close?.());

describe("analytics reports", () => {
  const range = { from: now - 7 * DAY, to: now };
  it("counts page views, visitors and sessions", async () => {
    expect(await overview(d1, range)).toEqual({ pageviews: 4, visitors: 3, sessions: 3, consentedVisitors: 1 });
  });
  it("groups sources: UTM source first, then referrer, then direct", async () => {
    const rows = await breakdown(d1, "source", range);
    expect(Object.fromEntries(rows.map((r) => [r.label, r.visitors]))).toEqual({ instagram: 1, "google.com": 1, "(direct)": 2 });
    expect((await breakdown(d1, "landing", range)).find((r) => r.label === "/tournaments/open-cup")?.visitors).toBe(2);
  });
  it("shows tournament views next to entries", async () => {
    const open = (await tournamentPerformance(d1, range)).find((t) => t.slug === "open-cup");
    expect(open).toMatchObject({ views: 3, visitors: 3, entries: 1 });
  });
  it("builds the funnel from real players only", async () => {
    expect(await funnel(d1, range)).toEqual([
      { step: "visit", count: 3 },
      { step: "signup", count: 5 },
      { step: "entry", count: 2 },
      { step: "result", count: 1 },
    ]);
  });
});

describe("visitor linking, audiences and deletion", () => {
  it("links a consented visitor to the account once and backfills its history and consent", async () => {
    expect(await linkVisitor(d1, "v-u0", "u0", "c-u0", now)).toBe(true);
    expect(await linkVisitor(d1, "v-u0", "u0", "c-u0", now)).toBe(false);
    const a = await userActivity(d1, "u0");
    expect(a.totals).toEqual({ pageviews: 1, sessions: 1, browsers: 1 });
    expect(a.firstTouch?.referrer_host).toBe("google.com");
    expect(await latestConsent(d1, "u0")).toMatchObject({ marketing: 1 });
  });

  it("finds viewers of an open tournament who did not enter, and exports only marketing consent", async () => {
    const members = await audienceMembers(d1, "viewed_no_entry", now);
    expect(members.map((m) => m.id)).toEqual(["u0"]);
    expect(exportable(members).map((m) => m.email)).toEqual(["u0@example.com"]);
  });

  it("finds lapsed players and players who never entered, never walk-ins", async () => {
    expect((await audienceMembers(d1, "lapsed_30d", now)).map((m) => m.id)).toEqual(["u1"]);
    const never = (await audienceMembers(d1, "signed_up_no_entry", now)).map((m) => m.id).sort();
    expect(never).toEqual(["u0", "u3", "u4"]);
    // u3 has no consent at all: listed, but never exported.
    expect(exportable(await audienceMembers(d1, "signed_up_no_entry", now)).map((m) => m.id)).toEqual(["u0"]);
    expect((await audienceMembers(d1, "all_consented", now)).map((m) => m.id)).toEqual(["u0"]);
  });

  it("exports and then deletes a person's tracking data with the account", async () => {
    expect((await trackingDataFor(d1, "u0")).pageViews).toHaveLength(1);
    const db = createDb(d1);
    await db.batch([...deleteTrackingQueries(db, "u0")]);
    const after = await trackingDataFor(d1, "u0");
    expect(after).toEqual({ consents: [], linkedBrowsers: [], pageViews: [] });
    expect((await overview(d1, { from: 0, to: now })).pageviews).toBe(3);
  });

  it("removes page views older than 13 months", async () => {
    await insertEvent(d1, ev({ ts: now - 400 * DAY })).run();
    expect(await cleanupAnalytics(d1, now)).toBe(1);
    expect((await overview(d1, { from: 0, to: now })).pageviews).toBe(3);
  });
});
