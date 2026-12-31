import { and, eq, or } from "drizzle-orm";
import { createDb } from "@/db";
import { liveMatches, liveRounds, liveStaff, registrations, results, tournaments, users } from "@/db/schema";
import { trackingDataFor } from "@/lib/analytics/store";

/**
 * Everything the site holds about one person (UU PDP right of access), as JSON: account, entries,
 * results, live matches, tournaments they run, consent history, linked browsers and page views. Used by the player and by admins.
 */
export async function personalData(d1: D1Database, userId: string) {
  const db = createDb(d1);
  const account = await db
    .select({ id: users.id, name: users.name, displayName: users.displayName, email: users.email, phone: users.phone, city: users.city, image: users.image, role: users.role, createdAt: users.createdAt, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  if (!account) return null;
  const [entries, res, matches, organizes, tracking] = await Promise.all([
    db
      .select({ tournament: tournaments.name, startsAt: tournaments.startsAt, status: registrations.status, paymentStatus: registrations.paymentStatus, playerNote: registrations.playerNote, createdAt: registrations.createdAt })
      .from(registrations)
      .innerJoin(tournaments, eq(tournaments.id, registrations.tournamentId))
      .where(eq(registrations.userId, userId)),
    db
      .select({ tournament: tournaments.name, place: results.place, wins: results.wins, losses: results.losses, draws: results.draws, points: results.pointsAwarded })
      .from(results)
      .innerJoin(tournaments, eq(tournaments.id, results.tournamentId))
      .where(eq(results.userId, userId)),
    db
      .select({ tournament: tournaments.name, stage: liveMatches.stage, round: liveMatches.round, table: liveMatches.tableNo, playerA: liveMatches.playerA, result: liveMatches.result })
      .from(liveMatches)
      .innerJoin(tournaments, eq(tournaments.id, liveMatches.tournamentId))
      // A draft round stays with the TO until it is published.
      .innerJoin(liveRounds, and(eq(liveRounds.tournamentId, liveMatches.tournamentId), eq(liveRounds.stage, liveMatches.stage), eq(liveRounds.round, liveMatches.round), eq(liveRounds.status, "published")))
      .where(or(eq(liveMatches.playerA, userId), eq(liveMatches.playerB, userId))),
    db.select({ tournament: tournaments.name, since: liveStaff.createdAt }).from(liveStaff).innerJoin(tournaments, eq(tournaments.id, liveStaff.tournamentId)).where(eq(liveStaff.userId, userId)),
    trackingDataFor(d1, userId),
  ]);
  return { exportedAt: new Date().toISOString(), account, entries, results: res, liveMatches: matches.map(({ playerA, ...m }) => ({ ...m, side: playerA === userId ? "a" : "b" })), organizes, ...tracking };
}

export function jsonDownload(data: unknown, name: string) {
  return new Response(JSON.stringify(data, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
}
