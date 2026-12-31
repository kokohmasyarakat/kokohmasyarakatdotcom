"use server";

import { and, eq, inArray, like, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { registrations, results, series, tournaments, users } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { tournamentCancelledMessage } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/send";
import { getEnv } from "@/lib/env";
import { getTranslations } from "next-intl/server";
import { formValues, parseTournamentForm, toFieldErrors, type FormState } from "@/lib/domain/forms";
import { canTransition, type TournamentStatus } from "@/lib/domain/tournament-status";
import { slugify } from "@/lib/domain/slug";
import { tournamentRef } from "@/lib/entry-notify";
import { setOrganizer } from "@/lib/organizer";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";
import { TOURNAMENT_STATUSES } from "@/db/schema";

function refresh(slug?: string) {
  revalidatePath("/admin/tournaments");
  revalidatePath("/tournaments");
  revalidatePath("/");
  if (slug) revalidatePath(`/tournaments/${slug}`);
}

/** Creates (no id, always as a draft) or updates a tournament's details. Status changes go through changeTournamentStatus. */
export async function saveTournament(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const values = formValues(fd);
  const parsed = parseTournamentForm(fd);
  if (!parsed.success) return { ok: false, errors: toFieldErrors(parsed.error), values };
  const input = parsed.data;
  const db = await getDb();

  if (input.seriesId) {
    const exists = await db.select({ id: series.id }).from(series).where(eq(series.id, input.seriesId)).get();
    if (!exists) return { ok: false, errors: { seriesId: "invalid" }, values };
  }
  const clash = await db
    .select({ id: tournaments.id })
    .from(tournaments)
    .where(id ? and(eq(tournaments.slug, input.slug), ne(tournaments.id, id)) : eq(tournaments.slug, input.slug))
    .get();
  if (clash) return { ok: false, errors: { slug: "slugTaken" }, values };

  if (!id) {
    const newId = crypto.randomUUID();
    await db.batch([
      db.insert(tournaments).values({ id: newId, ...input, status: "draft" }),
      auditEntry(db, { actorUserId: user.id, action: "tournament.created", entityType: "tournament", entityId: newId, after: input }),
    ]);
    refresh();
    redirect(`/admin/tournaments/${newId}?created=1`);
  }

  const before = await db.select().from(tournaments).where(eq(tournaments.id, id)).get();
  if (!before) return { ok: false, errors: { form: "generic" }, values };
  await db.batch([
    // A new start time needs a new 24-hour reminder.
    db.update(tournaments).set(before.startsAt.getTime() === input.startsAt.getTime() ? input : { ...input, reminderSentAt: null }).where(eq(tournaments.id, id)),
    auditEntry(db, { actorUserId: user.id, action: "tournament.updated", entityType: "tournament", entityId: id, before, after: input }),
  ]);
  refresh(before.slug);
  if (before.slug !== input.slug) refresh(input.slug);
  return { ok: true, errors: {} };
}

export type StatusResult = { ok: true; emailed?: number } | { ok: false; error: "transition" | "confirm" | "generic" };

/**
 * Moves a tournament to another status, if TOURNAMENT_TRANSITIONS allows it. Cancelling needs the
 * typed confirmation and emails every player who has an active entry (BRIEF 5.4).
 */
export async function changeTournamentStatus(id: string, to: string, confirmation = ""): Promise<StatusResult> {
  const { user } = await requireAdmin();
  if (!(TOURNAMENT_STATUSES as readonly string[]).includes(to)) return { ok: false, error: "transition" };
  const next = to as TournamentStatus;
  const db = await getDb();
  const t = await db.select().from(tournaments).where(eq(tournaments.id, id)).get();
  if (!t) return { ok: false, error: "generic" };
  if (!canTransition(t.status, next)) return { ok: false, error: "transition" };
  if (next === "cancelled" && !["CANCEL", "BATAL"].includes(confirmation.trim().toUpperCase())) return { ok: false, error: "confirm" };

  // Conditional on the status we read, so two admins changing it at once cannot both win.
  const [updated] = await db.batch([
    db.update(tournaments).set({ status: next }).where(and(eq(tournaments.id, id), eq(tournaments.status, t.status))).returning({ id: tournaments.id }),
    auditEntry(db, { actorUserId: user.id, action: `tournament.status.${next}`, entityType: "tournament", entityId: id, before: { status: t.status }, after: { status: next } }),
  ]);
  if (updated.length === 0) return { ok: false, error: "transition" };
  refresh(t.slug);

  if (next !== "cancelled") return { ok: true };
  const env = await getEnv();
  const entrants = await db
    .select({ email: users.email })
    .from(registrations)
    .innerJoin(users, eq(users.id, registrations.userId))
    .where(and(eq(registrations.tournamentId, id), inArray(registrations.status, ["pending", "confirmed", "waitlisted"]), eq(users.banned, false)));
  const ref = tournamentRef(env, t);
  await Promise.all(entrants.filter((e) => !e.email.endsWith(".invalid")).map((e) => sendEmail(env, tournamentCancelledMessage(e.email, ref))));
  return { ok: true, emailed: entrants.length };
}

/** Copies a tournament into a new draft with a fresh slug, then opens it for editing. */
export async function duplicateTournament(id: string) {
  const { user } = await requireAdmin();
  const db = await getDb();
  const t = await db.select().from(tournaments).where(eq(tournaments.id, id)).get();
  if (!t) redirect("/admin/tournaments");

  const base = `${slugify(t.name)}-copy`;
  const taken = new Set((await db.select({ slug: tournaments.slug }).from(tournaments).where(like(tournaments.slug, `${base}%`))).map((r) => r.slug));
  let slug = base;
  for (let n = 2; taken.has(slug); n++) slug = `${base}-${n}`;

  const { id: _id, createdAt: _c, updatedAt: _u, resultsPublishedAt: _r, reminderSentAt: _s, status: _st, slug: _sl, name, ...rest } = t;
  const newId = crypto.randomUUID();
  const suffix = (await getTranslations("admin.tournaments"))("copySuffix");
  const copy = { ...rest, id: newId, name: `${name} ${suffix}`, slug, status: "draft" as const };
  await db.batch([
    db.insert(tournaments).values(copy),
    auditEntry(db, { actorUserId: user.id, action: "tournament.duplicated", entityType: "tournament", entityId: newId, before: { from: id }, after: copy }),
  ]);
  refresh();
  redirect(`/admin/tournaments/${newId}?created=1`);
}

/** Names an account TO of this tournament, or takes that away. */
export async function setTournamentOrganizer(id: string, userId: string, on: boolean): Promise<{ ok: boolean }> {
  const { user } = await requireAdmin();
  if (typeof id !== "string" || typeof userId !== "string" || typeof on !== "boolean") return { ok: false };
  return { ok: await setOrganizer(await getDb(), { tournamentId: id, userId, actorUserId: user.id, on }) };
}

export type DeleteResult = { ok: false; error: "confirm" | "generic" };

/** Typed confirmation for deletes: DELETE or HAPUS, any case. */
const confirmsDelete = (v: string) => ["DELETE", "HAPUS"].includes(v.trim().toUpperCase());

/**
 * Deletes a tournament with its entries and results (no emails: cancel first to tell players).
 * The series is touched so its cached leaderboard is rebuilt without this tournament.
 */
export async function deleteTournament(id: string, confirmation: string): Promise<DeleteResult> {
  const { user } = await requireAdmin();
  if (!confirmsDelete(confirmation)) return { ok: false, error: "confirm" };
  const db = await getDb();
  const t = await db.select().from(tournaments).where(eq(tournaments.id, id)).get();
  if (!t) return { ok: false, error: "generic" };
  await db.batch([
    db.delete(results).where(eq(results.tournamentId, id)),
    db.delete(registrations).where(eq(registrations.tournamentId, id)),
    db.delete(tournaments).where(eq(tournaments.id, id)),
    ...(t.seriesId ? [db.update(series).set({ updatedAt: new Date() }).where(eq(series.id, t.seriesId))] : []),
    auditEntry(db, { actorUserId: user.id, action: "tournament.deleted", entityType: "tournament", entityId: id, before: t }),
  ]);
  const key = t.coverImageUrl?.match(/(covers\/[^?#]+)$/)?.[1];
  if (key?.startsWith(`covers/${id}/`)) await (await getEnv()).MEDIA.delete(key);
  refresh(t.slug);
  redirect("/admin/tournaments");
}
