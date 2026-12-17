// Read side of the analytics dashboard. Plain D1 SQL over analytics_events plus the existing
// users, registrations and results tables (the funnel needs no extra tracking). Times are Unix ms.

const DAY_SQL = "strftime('%Y-%m-%d', ts / 1000 + 25200, 'unixepoch')"; // WIB = UTC+7

export const DIMENSIONS = {
  source: "COALESCE(utm_source, referrer_host, '(direct)')",
  campaign: "utm_campaign || ' (' || COALESCE(utm_source, '?') || ' / ' || COALESCE(utm_medium, '?') || ')'",
  referrer: "referrer_host",
  landing: "CASE WHEN is_landing = 1 THEN path END",
  page: "path",
  device: "device",
  browser: "browser",
  country: "country",
  city: "city",
} as const;
export type Dimension = keyof typeof DIMENSIONS;

export type Range = { from: number; to: number };

/** The last `days` days up to now. */
export const lastDays = (days: number, now = Date.now()): Range => ({ from: now - days * 86_400_000, to: now });

export async function overview(d1: D1Database, r: Range) {
  return (await d1
    .prepare(
      `SELECT count(*) AS pageviews, count(DISTINCT visitor_key) AS visitors, count(DISTINCT session_key) AS sessions,
              count(DISTINCT CASE WHEN consented = 1 THEN visitor_key END) AS consentedVisitors
       FROM analytics_events WHERE ts >= ?1 AND ts < ?2`,
    )
    .bind(r.from, r.to)
    .first<{ pageviews: number; visitors: number; sessions: number; consentedVisitors: number }>())!;
}

export async function daily(d1: D1Database, r: Range) {
  const { results } = await d1
    .prepare(`SELECT ${DAY_SQL} AS day, count(*) AS pageviews, count(DISTINCT visitor_key) AS visitors FROM analytics_events WHERE ts >= ?1 AND ts < ?2 GROUP BY day ORDER BY day`)
    .bind(r.from, r.to)
    .all<{ day: string; pageviews: number; visitors: number }>();
  return results;
}

export async function breakdown(d1: D1Database, dim: Dimension, r: Range, limit = 10) {
  const expr = DIMENSIONS[dim];
  const { results } = await d1
    .prepare(
      `SELECT ${expr} AS label, count(*) AS pageviews, count(DISTINCT visitor_key) AS visitors
       FROM analytics_events WHERE ts >= ?1 AND ts < ?2 AND (${expr}) IS NOT NULL
       GROUP BY label ORDER BY visitors DESC, pageviews DESC LIMIT ?3`,
    )
    .bind(r.from, r.to, limit)
    .all<{ label: string; pageviews: number; visitors: number }>();
  return results;
}

const REAL_USER = "u.deleted_at IS NULL AND u.email NOT LIKE '%.invalid' AND u.role = 'player'";

/**
 * Visit → sign-up → tournament entry → result. Visitors are everyone counted in the range; the
 * later steps follow the players who signed up in the range (a cohort), so each step is a subset.
 */
export async function funnel(d1: D1Database, r: Range) {
  const [v, s] = await d1.batch<Record<string, number>>([
    d1.prepare("SELECT count(DISTINCT visitor_key) AS visitors FROM analytics_events WHERE ts >= ?1 AND ts < ?2").bind(r.from, r.to),
    d1
      .prepare(
        `SELECT count(*) AS signups,
                sum(EXISTS (SELECT 1 FROM registrations g WHERE g.user_id = u.id AND g.status NOT IN ('withdrawn', 'rejected'))) AS entered,
                sum(EXISTS (SELECT 1 FROM results x WHERE x.user_id = u.id)) AS resulted
         FROM users u WHERE u.created_at >= ?1 AND u.created_at < ?2 AND ${REAL_USER}`,
      )
      .bind(r.from, r.to),
  ]);
  const a = v!.results[0]!;
  const b = s!.results[0]!;
  return [
    { step: "visit", count: a.visitors ?? 0 },
    { step: "signup", count: b.signups ?? 0 },
    { step: "entry", count: b.entered ?? 0 },
    { step: "result", count: b.resulted ?? 0 },
  ] as const;
}

/** Views and visitors of each recent tournament page next to its entries. */
export async function tournamentPerformance(d1: D1Database, r: Range, limit = 20) {
  const { results } = await d1
    .prepare(
      `SELECT t.id, t.name, t.slug, t.status, t.starts_at AS startsAt,
              (SELECT count(*) FROM analytics_events e WHERE e.path = '/tournaments/' || t.slug AND e.ts >= ?1 AND e.ts < ?2) AS views,
              (SELECT count(DISTINCT visitor_key) FROM analytics_events e WHERE e.path = '/tournaments/' || t.slug AND e.ts >= ?1 AND e.ts < ?2) AS visitors,
              (SELECT count(*) FROM registrations g WHERE g.tournament_id = t.id AND g.status NOT IN ('withdrawn', 'rejected')) AS entries
       FROM tournaments t WHERE t.status <> 'draft' ORDER BY t.starts_at DESC LIMIT ?3`,
    )
    .bind(r.from, r.to, limit)
    .all<{ id: string; name: string; slug: string; status: string; startsAt: number; views: number; visitors: number; entries: number }>();
  return results;
}

/** One player's linked history for the admin user page (only consented visits are ever linked). */
export async function userActivity(d1: D1Database, userId: string, limit = 50) {
  const [events, first, totals] = await d1.batch<Record<string, unknown>>([
    d1.prepare("SELECT ts, path, referrer_host, utm_source, utm_medium, utm_campaign, device, browser, country, city FROM analytics_events WHERE user_id = ?1 ORDER BY ts DESC LIMIT ?2").bind(userId, limit),
    d1.prepare("SELECT ts, path, referrer_host, utm_source, utm_medium, utm_campaign FROM analytics_events WHERE user_id = ?1 ORDER BY ts ASC LIMIT 1").bind(userId),
    d1.prepare("SELECT count(*) AS pageviews, count(DISTINCT session_key) AS sessions, (SELECT count(*) FROM visitor_links WHERE user_id = ?1) AS browsers FROM analytics_events WHERE user_id = ?1").bind(userId),
  ]);
  type Ev = { ts: number; path: string; referrer_host: string | null; utm_source: string | null; utm_medium: string | null; utm_campaign: string | null; device: string | null; browser: string | null; country: string | null; city: string | null };
  return {
    events: events!.results as Ev[],
    firstTouch: (first!.results[0] as Ev | undefined) ?? null,
    totals: totals!.results[0] as { pageviews: number; sessions: number; browsers: number },
  };
}
