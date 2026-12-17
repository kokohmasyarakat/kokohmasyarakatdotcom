"use server";

import { and, eq, isNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PLACEMENTS, registrations, results, tournaments, users } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { checkResults, type ResultsProblem } from "@/lib/domain/results-input";
import { resultsPublishedMessage } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/send";
import { tournamentRef } from "@/lib/entry-notify";
import { getEnv } from "@/lib/env";
import { placeOfPlacement, placementFromPlace, pointsFor } from "@/lib/leaderboard";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export type ResultsActionResult = { ok: true; emailed?: number } | { ok: false; error: ResultsProblem | { kind: "status" | "noResults" | "invalid" } };

const n = z.number().int().min(0).max(10000).nullable();
const rowsSchema = z
  .array(z.object({ userId: z.string().min(1), placement: z.enum(PLACEMENTS).nullable(), wins: n, losses: n, noShowLosses: n }))
  .max(1000);

/** Players allowed in a tournament's results: confirmed entries plus anyone already in its results. */
async function allowedPlayers(tournamentId: string) {
  const db = await getDb();
  const [entries, existing] = await Promise.all([
    db.select({ userId: registrations.userId }).from(registrations).where(and(eq(registrations.tournamentId, tournamentId), eq(registrations.status, "confirmed"))),
    db.select({ userId: results.userId }).from(results).where(eq(results.tournamentId, tournamentId)),
  ]);
  return new Set([...entries, ...existing].map((r) => r.userId));
}


function refresh(id: string, slug: string) {
  revalidatePath(`/admin/tournaments/${id}/results`);
  revalidatePath(`/tournaments/${slug}`);
  revalidatePath("/", "layout");
}

/**
 * Saves the results grid. Before publishing it is a draft (no points). After publishing, the same
 * save recomputes this tournament's points with its current bonus points. Participants = players
 * in the results.
 */
export async function saveResults(tournamentId: string, input: unknown): Promise<ResultsActionResult> {
  const { user } = await requireAdmin();
  const parsed = rowsSchema.safeParse(input);
  if (!parsed.success) return { ok: false, error: { kind: "invalid" } };
  const db = await getDb();
  const t = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).get();
  if (!t) return { ok: false, error: { kind: "invalid" } };
  if (!["registration_closed", "in_progress", "completed"].includes(t.status)) return { ok: false, error: { kind: "status" } };
  const problem = checkResults(parsed.data, await allowedPlayers(tournamentId));
  if (problem) return { ok: false, error: problem };

  const published = Boolean(t.resultsPublishedAt);
  const before = await db.select().from(results).where(eq(results.tournamentId, tournamentId));
  const now = new Date();
  // D1 allows at most 100 bound values per statement, so removed rows are deleted one by one.
  const keep = new Set(parsed.data.map((r) => r.userId));
  const placements = parsed.data.map((r) => r.placement!);
  const batch = [
    ...before.filter((r) => !keep.has(r.userId)).map((r) => db.delete(results).where(eq(results.id, r.id))),
    ...parsed.data.map((r) => {
      const record = { place: placeOfPlacement(r.placement!, placements), placement: r.placement!, wins: r.wins, losses: r.losses, noShowLosses: r.noShowLosses };
      const values = { ...record, pointsAwarded: published ? pointsFor(record, t.bonusPoints, parsed.data.length) : null, updatedAt: now };
      return db.insert(results).values({ id: crypto.randomUUID(), tournamentId, userId: r.userId, ...values }).onConflictDoUpdate({ target: [results.tournamentId, results.userId], set: values });
    }),
    db.update(tournaments).set({ updatedAt: now }).where(eq(tournaments.id, tournamentId)),
    auditEntry(db, { actorUserId: user.id, action: published ? "result.updated" : "result.draft_saved", entityType: "tournament", entityId: tournamentId, before, after: parsed.data }),
  ];
  await db.batch(batch as [(typeof batch)[number], ...typeof batch]);
  refresh(tournamentId, t.slug);
  return { ok: true };
}

/** Computes and stores points, marks results published, completes the tournament and emails players. */
export async function publishResults(tournamentId: string): Promise<ResultsActionResult> {
  const { user } = await requireAdmin();
  const env = await getEnv();
  const db = await getDb();
  const t = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).get();
  if (!t) return { ok: false, error: { kind: "invalid" } };
  if (t.resultsPublishedAt || !["registration_closed", "in_progress", "completed"].includes(t.status)) return { ok: false, error: { kind: "status" } };
  const rows = await db.select().from(results).where(eq(results.tournamentId, tournamentId));
  if (rows.length === 0) return { ok: false, error: { kind: "noResults" } };
  const problem = checkResults(rows.map((r) => ({ userId: r.userId, placement: r.placement ?? placementFromPlace(r.place) })), new Set(rows.map((r) => r.userId)));
  if (problem) return { ok: false, error: problem };

  const now = new Date();
  const points = new Map(rows.map((r) => [r.id, pointsFor(r, t.bonusPoints, rows.length)]));
  // Points first (repeating them is harmless), then the claim, which is conditional on "not yet
  // published" so a double click cannot publish and email twice. A tournament is never marked
  // published without its points.
  const updates = rows.map((r) => db.update(results).set({ pointsAwarded: points.get(r.id)!, updatedAt: now }).where(eq(results.id, r.id)));
  await db.batch(updates as [(typeof updates)[number], ...typeof updates]);
  const claimed = await db
    .update(tournaments)
    .set({ resultsPublishedAt: now, status: "completed", updatedAt: now })
    .where(and(eq(tournaments.id, tournamentId), isNull(tournaments.resultsPublishedAt)))
    .returning({ id: tournaments.id });
  if (claimed.length === 0) return { ok: false, error: { kind: "status" } };
  await db.batch([
    auditEntry(db, { actorUserId: user.id, action: "result.published", entityType: "tournament", entityId: tournamentId, before: { status: t.status }, after: { status: "completed", points: Object.fromEntries(rows.map((r) => [r.userId, points.get(r.id)])) } }),
  ]);

  const recipients = await db
    .select({ id: users.id, email: users.email, deletedAt: users.deletedAt })
    .from(results)
    .innerJoin(users, eq(users.id, results.userId))
    .where(eq(results.tournamentId, tournamentId));
  const ref = tournamentRef(env, t);
  let emailed = 0;
  await Promise.all(
    rows.map(async (r) => {
      const u = recipients.find((x) => x.id === r.userId);
      if (!u || u.deletedAt || u.email.endsWith(".invalid")) return;
      await sendEmail(env, resultsPublishedMessage(u.email, ref, { placement: r.placement ?? placementFromPlace(r.place), points: points.get(r.id)! }));
      emailed++;
    }),
  );
  refresh(tournamentId, t.slug);
  return { ok: true, emailed };
}

/** Explicit admin action: recompute this tournament's points with its current bonus points. */
export async function recalculatePoints(tournamentId: string): Promise<ResultsActionResult> {
  const { user } = await requireAdmin();
  const db = await getDb();
  const t = await db.select().from(tournaments).where(eq(tournaments.id, tournamentId)).get();
  if (!t?.resultsPublishedAt) return { ok: false, error: { kind: "status" } };
  const rows = await db.select().from(results).where(eq(results.tournamentId, tournamentId));
  const now = new Date();
  const after = rows.map((r) => ({ id: r.id, userId: r.userId, points: pointsFor(r, t.bonusPoints, rows.length) }));
  const batch = [
    ...after.map((r) => db.update(results).set({ pointsAwarded: r.points, updatedAt: now }).where(eq(results.id, r.id))),
    db.update(tournaments).set({ updatedAt: now }).where(eq(tournaments.id, tournamentId)),
    auditEntry(db, { actorUserId: user.id, action: "result.recalculated", entityType: "tournament", entityId: tournamentId, before: rows.map((r) => ({ userId: r.userId, points: r.pointsAwarded })), after }),
  ];
  await db.batch(batch as [(typeof batch)[number], ...typeof batch]);
  refresh(tournamentId, t.slug);
  return { ok: true };
}
