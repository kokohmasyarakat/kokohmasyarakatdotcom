import { eq } from "drizzle-orm";
import { createDb } from "@/db";
import { registrations, results, tournaments, users } from "@/db/schema";
import { trackingDataFor } from "@/lib/analytics/store";

/**
 * Everything the site holds about one person (UU PDP right of access), as JSON: account, entries,
 * results, consent history, linked browsers and page views. Used by the player and by admins.
 */
export async function personalData(d1: D1Database, userId: string) {
  const db = createDb(d1);
  const account = await db
    .select({ id: users.id, name: users.name, displayName: users.displayName, email: users.email, phone: users.phone, city: users.city, image: users.image, role: users.role, createdAt: users.createdAt, deletedAt: users.deletedAt })
    .from(users)
    .where(eq(users.id, userId))
    .get();
  if (!account) return null;
  const [entries, res, tracking] = await Promise.all([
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
    trackingDataFor(d1, userId),
  ]);
  return { exportedAt: new Date().toISOString(), account, entries, results: res, ...tracking };
}

export function jsonDownload(data: unknown, name: string) {
  return new Response(JSON.stringify(data, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": `attachment; filename="${name}"`, "cache-control": "no-store" },
  });
}
