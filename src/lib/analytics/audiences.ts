// Remarketing audiences. Built only from consented, account-linked data and the league's own
// tables; the export lists only players whose newest consent choice includes marketing.

const DAY = 86_400_000;
const LATEST_MARKETING = "(SELECT c.marketing FROM consents c WHERE c.user_id = u.id ORDER BY c.created_at DESC LIMIT 1)";
const ELIGIBLE = "u.deleted_at IS NULL AND u.banned = 0 AND u.email NOT LIKE '%.invalid' AND u.role = 'player'";
const ACTIVE_ENTRY = "g.status NOT IN ('withdrawn', 'rejected')";

export const AUDIENCES = {
  /** Looked at an announced or open tournament in the last 30 days, but has no entry in it. */
  viewed_no_entry: (now: number) => ({
    sql: `SELECT DISTINCT u.id, u.email, u.display_name AS displayName, ${LATEST_MARKETING} AS marketing
          FROM analytics_events e
          JOIN tournaments t ON e.path = '/tournaments/' || t.slug
          JOIN users u ON u.id = e.user_id
          WHERE e.ts >= ?1 AND t.status IN ('published', 'registration_open') AND ${ELIGIBLE}
            AND NOT EXISTS (SELECT 1 FROM registrations g WHERE g.tournament_id = t.id AND g.user_id = u.id)`,
    params: [now - 30 * DAY],
  }),
  /** Has entered at least once, but not in the last 30 days. */
  lapsed_30d: (now: number) => ({
    sql: `SELECT u.id, u.email, u.display_name AS displayName, ${LATEST_MARKETING} AS marketing
          FROM users u JOIN registrations g ON g.user_id = u.id AND ${ACTIVE_ENTRY}
          WHERE ${ELIGIBLE} GROUP BY u.id HAVING max(g.created_at) < ?1`,
    params: [now - 30 * DAY],
  }),
  /** Created an account but never entered a tournament. */
  signed_up_no_entry: () => ({
    sql: `SELECT u.id, u.email, u.display_name AS displayName, ${LATEST_MARKETING} AS marketing
          FROM users u WHERE ${ELIGIBLE} AND NOT EXISTS (SELECT 1 FROM registrations g WHERE g.user_id = u.id AND ${ACTIVE_ENTRY})`,
    params: [],
  }),
  /** Every player who agreed to marketing. */
  all_consented: () => ({
    sql: `SELECT u.id, u.email, u.display_name AS displayName, ${LATEST_MARKETING} AS marketing FROM users u WHERE ${ELIGIBLE} AND ${LATEST_MARKETING} = 1`,
    params: [],
  }),
} as const;
export type AudienceKey = keyof typeof AUDIENCES;
export const AUDIENCE_KEYS = Object.keys(AUDIENCES) as AudienceKey[];
export const isAudienceKey = (k: string): k is AudienceKey => (AUDIENCE_KEYS as string[]).includes(k);

export type AudienceMember = { id: string; email: string; displayName: string; marketing: number | null };

export async function audienceMembers(d1: D1Database, key: AudienceKey, now = Date.now()) {
  const q = AUDIENCES[key](now);
  const { results } = await d1.prepare(q.sql).bind(...q.params).all<AudienceMember>();
  return results;
}

/** The rows that may leave the site: players who consented to marketing. */
export const exportable = (members: AudienceMember[]) => members.filter((m) => m.marketing === 1);
