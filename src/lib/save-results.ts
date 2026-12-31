import "server-only";
import { eq } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Db } from "@/db";
import { results, tournaments } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import type { ResultRow } from "@/lib/domain/results-input";
import { placeOfPlacement, pointsFor } from "@/lib/leaderboard";

/**
 * The statements that replace a tournament's results, for the results screen and for a finished live
 * event. `rows` have passed checkResults. A draft gets no points; a published tournament is scored again.
 */
export function saveResultsStatements(
  db: Db,
  a: { actorUserId: string; tournament: typeof tournaments.$inferSelect; before: (typeof results.$inferSelect)[]; rows: ResultRow[] },
): BatchItem<"sqlite">[] {
  const { tournament: t, before, rows } = a;
  const published = Boolean(t.resultsPublishedAt);
  const now = new Date();
  // D1 allows at most 100 bound values per statement, so removed rows are deleted one by one.
  const keep = new Set(rows.map((r) => r.userId));
  const placements = rows.map((r) => r.placement!);
  return [
    ...before.filter((r) => !keep.has(r.userId)).map((r) => db.delete(results).where(eq(results.id, r.id))),
    ...rows.map((r) => {
      const record = { place: placeOfPlacement(r.placement!, placements), placement: r.placement!, wins: r.wins, losses: r.losses, noShowLosses: r.noShowLosses };
      const values = { ...record, pointsAwarded: published ? pointsFor(record, t.bonusPoints, rows.length) : null, updatedAt: now };
      return db.insert(results).values({ id: crypto.randomUUID(), tournamentId: t.id, userId: r.userId, ...values }).onConflictDoUpdate({ target: [results.tournamentId, results.userId], set: values });
    }),
    db.update(tournaments).set({ updatedAt: now }).where(eq(tournaments.id, t.id)),
    auditEntry(db, { actorUserId: a.actorUserId, action: published ? "result.updated" : "result.draft_saved", entityType: "tournament", entityId: t.id, before, after: rows }),
  ];
}
