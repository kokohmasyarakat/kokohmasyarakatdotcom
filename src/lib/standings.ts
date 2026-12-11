import "server-only";
import { and, eq, isNotNull, ne, sql } from "drizzle-orm";
import { registrations, results, series, tournaments, users } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { computeLeaderboard, type Standing } from "@/lib/leaderboard";
import { getDb } from "@/lib/queries";

export type LeaderboardRow = Standing & { displayName: string; image: string | null; city: string | null; deleted: boolean };

/**
 * The version is read from D1 (latest change to the series or any of its tournaments, plus the
 * number of published results), so a results save, publish or edit always lands on a new cache
 * key without a separate counter that could drift. Old keys expire on their own.
 */
async function leaderboardVersion(seriesId: string) {
  const db = await getDb();
  const row = await db
    .select({
      v: sql<string>`(select updated_at from ${series} where id = ${seriesId}) || '-' ||
        coalesce((select max(updated_at) from ${tournaments} where series_id = ${seriesId}), 0) || '-' ||
        (select count(*) from ${results} r join ${tournaments} t on t.id = r.tournament_id where t.series_id = ${seriesId} and t.results_published_at is not null)`,
    })
    .from(sql`(select 1)`)
    .get();
  return row?.v ?? "0";
}

async function computeFromDb(seriesId: string): Promise<LeaderboardRow[]> {
  const db = await getDb();
  const s = await db.select().from(series).where(eq(series.id, seriesId)).get();
  if (!s) return [];
  const rows = await db
    .select({
      userId: results.userId,
      tournamentId: results.tournamentId,
      startsAt: tournaments.startsAt,
      place: results.place,
      pointsAwarded: results.pointsAwarded,
      registeredAt: registrations.createdAt,
      displayName: users.displayName,
      image: users.image,
      city: users.city,
      deletedAt: users.deletedAt,
    })
    .from(results)
    .innerJoin(tournaments, eq(tournaments.id, results.tournamentId))
    .innerJoin(users, eq(users.id, results.userId))
    .leftJoin(registrations, and(eq(registrations.tournamentId, results.tournamentId), eq(registrations.userId, results.userId)))
    .where(and(eq(tournaments.seriesId, seriesId), isNotNull(tournaments.resultsPublishedAt), ne(tournaments.status, "cancelled"), isNotNull(results.pointsAwarded)));
  const standings = computeLeaderboard(
    rows.map((r) => ({ userId: r.userId, tournamentId: r.tournamentId, startsAt: r.startsAt.getTime(), place: r.place, pointsAwarded: r.pointsAwarded ?? 0, registeredAt: r.registeredAt?.getTime() ?? null })),
    { countingRule: s.countingRule, bestNCount: s.bestNCount, tiebreakers: s.tiebreakers },
  );
  const info = new Map(rows.map((r) => [r.userId, r]));
  return standings.map((st) => {
    const u = info.get(st.userId)!;
    return { ...st, displayName: u.displayName, image: u.image, city: u.city, deleted: Boolean(u.deletedAt) };
  });
}

/** Series leaderboard, cached in KV per version (BRIEF 5.5). Profile changes show within the TTL. */
export async function getLeaderboard(seriesId: string): Promise<LeaderboardRow[]> {
  const env = await getEnv();
  const key = `leaderboard:${seriesId}:v${await leaderboardVersion(seriesId)}`;
  const cached = env.CACHE ? await env.CACHE.get<LeaderboardRow[]>(key, "json").catch(() => null) : null;
  if (cached) return cached;
  const fresh = await computeFromDb(seriesId);
  if (env.CACHE) await env.CACHE.put(key, JSON.stringify(fresh), { expirationTtl: 600 }).catch((e) => console.warn("[leaderboard] cache put failed", e));
  return fresh;
}

/** The series the site leads with: newest active series, else the newest completed one. */
export async function currentSeries() {
  const db = await getDb();
  return db
    .select()
    .from(series)
    .where(sql`${series.status} in ('active', 'completed')`)
    .orderBy(sql`case ${series.status} when 'active' then 0 else 1 end`, sql`${series.seasonYear} desc`, sql`${series.createdAt} desc`)
    .get();
}
