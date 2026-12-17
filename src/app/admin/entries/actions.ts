"use server";

import { and, eq, like, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { PAYMENT_STATUSES, registrations, tournaments, users } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { canAdminTransition, freesPlace, isActive, type RegistrationStatus } from "@/lib/domain/registration-status";
import { notifyEntries } from "@/lib/entry-notify";
import type { AuthEnv } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { inviteToAccount } from "@/lib/invite";
import { approveStatement, promoteStatement, setStatusStatement, toPromoted, toWaitlistStatement } from "@/lib/registration";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";
import { displayNameSchema, emailSchema, fullNameSchema } from "@/lib/validation";
import type { EntryEmailKind } from "@/lib/email/templates";

export type EntryActionResult = { ok: true } | { ok: false; error: "transition" | "full" | "invalid" | "generic" };

const op = z.discriminatedUnion("op", [
  z.object({ op: z.literal("status"), to: z.enum(["confirmed", "waitlisted", "rejected", "no_show", "pending"]) }),
  z.object({ op: z.literal("payment"), to: z.enum(PAYMENT_STATUSES) }),
  z.object({ op: z.literal("seed"), seed: z.union([z.null(), z.number().int().min(1).max(10000)]) }),
  z.object({ op: z.literal("checkin"), checkedIn: z.boolean() }),
  z.object({ op: z.literal("note"), note: z.string().trim().max(1000) }),
]);

/**
 * Every change an admin makes to one entry. Status changes follow ADMIN_TRANSITIONS; approving
 * checks capacity inside the SQL; a confirmed player leaving moves the waitlist up. Each change is
 * written to the audit log and the player is emailed where the brief asks for it.
 */
export async function entryAction(entryId: string, input: unknown): Promise<EntryActionResult> {
  const { user } = await requireAdmin();
  const parsed = op.safeParse(input);
  if (!parsed.success || !z.string().min(1).safeParse(entryId).success) return { ok: false, error: "invalid" };
  const a = parsed.data;
  const env = await getEnv();
  const db = await getDb();
  const before = await db.select().from(registrations).where(eq(registrations.id, entryId)).get();
  if (!before) return { ok: false, error: "generic" };
  const now = Date.now();
  const audit = (action: string, after: unknown) =>
    auditEntry(db, { actorUserId: user.id, action, entityType: "registration", entityId: entryId, before, after });
  const emails: { entryId: string; kind: EntryEmailKind }[] = [];

  if (a.op === "status") {
    const from = before.status as RegistrationStatus;
    if (!canAdminTransition(from, a.to)) return { ok: false, error: "transition" };
    const stmt =
      a.to === "confirmed"
        ? approveStatement(env.DB, entryId, now)
        : a.to === "waitlisted"
          ? toWaitlistStatement(env.DB, entryId, now)
          : setStatusStatement(env.DB, entryId, a.to, [from], now);
    const changed = (await stmt.all()).results.length > 0;
    if (!changed) return { ok: false, error: a.to === "confirmed" ? "full" : "transition" };

    const promoted = freesPlace(from, a.to) ? toPromoted((await promoteStatement(env.DB, before.tournamentId, now).all<{ id: string; user_id: string; status: "confirmed" | "pending" }>()).results) : null;
    const audits = [audit(`registration.${a.to}`, { status: a.to })];
    if (promoted) audits.push(auditEntry(db, { actorUserId: user.id, action: `registration.promoted.${promoted.status}`, entityType: "registration", entityId: promoted.id, after: { status: promoted.status } }));
    await db.batch(audits as [(typeof audits)[number], ...typeof audits]);

    if (a.to === "confirmed") emails.push({ entryId, kind: "confirmed" });
    if (a.to === "waitlisted") emails.push({ entryId, kind: "waitlisted" });
    if (a.to === "rejected") emails.push({ entryId, kind: "rejected" });
    if (promoted) emails.push({ entryId: promoted.id, kind: promoted.status === "confirmed" ? "promoted" : "promotedPending" });
  } else {
    const set =
      a.op === "payment"
        ? { paymentStatus: a.to }
        : a.op === "seed"
          ? { seed: a.seed }
          : a.op === "note"
            ? { adminNote: a.note || null }
            : { checkedInAt: a.checkedIn ? new Date(now) : null };
    if (a.op === "checkin" && a.checkedIn && before.status !== "confirmed") return { ok: false, error: "transition" };
    await db.batch([db.update(registrations).set(set).where(eq(registrations.id, entryId)), audit(`registration.${a.op}`, set)]);
  }

  await notifyEntries(env, db, emails);
  await refresh(before.tournamentId);
  return { ok: true };
}

export type BulkResult = { ok: true; done: number; failed: number };

/** One change applied to many entries (bulk confirm, check-in, payment, ...). Each goes through entryAction. */
export async function bulkEntryAction(entryIds: unknown, input: unknown): Promise<BulkResult> {
  await requireAdmin();
  const ids = z.array(z.string().min(1)).max(500).safeParse(entryIds);
  if (!ids.success) return { ok: true, done: 0, failed: 0 };
  let done = 0;
  // One at a time: approvals check capacity, so their order matters.
  for (const id of ids.data) if ((await entryAction(id, input)).ok) done++;
  return { ok: true, done, failed: ids.data.length - done };
}

export type PlayerMatch = { id: string; displayName: string; name: string; email: string | null; entered: boolean };

/** Players whose name, display name or email contains the search text, for the add-player picker. */
export async function searchPlayers(tournamentId: string, query: string): Promise<PlayerMatch[]> {
  await requireAdmin();
  const q = String(query ?? "").trim().toLowerCase().slice(0, 60);
  if (q.length < 2) return [];
  // LIKE wildcards in the search text are dropped rather than escaped.
  const pattern = `%${q.replace(/[%_]/g, "")}%`;
  const db = await getDb();
  const rows = await db
    .select({ id: users.id, displayName: users.displayName, name: users.name, email: users.email, status: registrations.status })
    .from(users)
    .leftJoin(registrations, and(eq(registrations.userId, users.id), eq(registrations.tournamentId, tournamentId)))
    .where(
      and(
        sql`${users.deletedAt} is null`,
        or(
          like(sql`lower(${users.displayName})`, pattern),
          like(sql`lower(${users.name})`, pattern),
          and(like(sql`lower(${users.email})`, pattern), sql`${users.email} not like '%.invalid'`),
        ),
      ),
    )
    .orderBy(sql`lower(${users.displayName})`)
    .limit(10);
  return rows.map((r) => ({
    id: r.id,
    displayName: r.displayName,
    name: r.name,
    email: r.email.endsWith(".invalid") ? null : r.email,
    entered: r.status ? isActive(r.status) : false,
  }));
}

export type AddPlayerResult = { ok: true; invited?: boolean } | { ok: false; error: "noUser" | "already" | "displayNameTaken" | "emailTaken" | "invalid" };

const addInput = z.union([
  z.object({ mode: z.literal("existing"), userId: z.string().min(1) }),
  z.object({
    mode: z.literal("walkin"),
    name: fullNameSchema,
    displayName: displayNameSchema,
    email: z.union([z.literal(""), emailSchema]).optional(),
  }),
]);

/**
 * Adds a player to a tournament as confirmed: an existing account picked from the search, or a
 * walk-in. A walk-in gets an account without a password so their results count; with an email it
 * is invited to set one (and claim those results), without one it gets an unreachable .invalid
 * address. The admin may go over capacity here on purpose.
 */
export async function addPlayer(tournamentId: string, input: unknown): Promise<AddPlayerResult> {
  const { user } = await requireAdmin();
  const parsed = addInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const env = await getEnv();
  const db = await getDb();
  const t = await db.select({ id: tournaments.id, fee: tournaments.entryFeeAmount }).from(tournaments).where(eq(tournaments.id, tournamentId)).get();
  if (!t) return { ok: false, error: "invalid" };
  const payment = t.fee ? ("unpaid" as const) : ("not_required" as const);
  const batch: Parameters<typeof db.batch>[0][number][] = [];

  let playerId: string;
  let inviteEmail: string | null = null;
  if (parsed.data.mode === "existing") {
    const found = await db.select({ id: users.id }).from(users).where(and(eq(users.id, parsed.data.userId), sql`${users.deletedAt} is null`)).get();
    if (!found) return { ok: false, error: "noUser" };
    playerId = found.id;
  } else {
    const { name, displayName } = parsed.data;
    inviteEmail = parsed.data.email || null;
    const taken = await db.select({ id: users.id }).from(users).where(sql`lower(${users.displayName}) = lower(${displayName})`).get();
    if (taken) return { ok: false, error: "displayNameTaken" };
    if (inviteEmail && (await db.select({ id: users.id }).from(users).where(sql`lower(${users.email}) = ${inviteEmail}`).get())) return { ok: false, error: "emailTaken" };
    playerId = crypto.randomUUID();
    batch.push(db.insert(users).values({ id: playerId, name, displayName, email: `walkin+${playerId}@placeholder.invalid`, emailVerified: false }));
    batch.push(auditEntry(db, { actorUserId: user.id, action: "user.walkin.created", entityType: "user", entityId: playerId, after: { name, displayName } }));
  }

  const existing = await db.select().from(registrations).where(and(eq(registrations.tournamentId, tournamentId), eq(registrations.userId, playerId))).get();
  if (existing && isActive(existing.status)) return { ok: false, error: "already" };
  const entryId = existing?.id ?? crypto.randomUUID();
  const values = { status: "confirmed" as const, waitlistPosition: null, paymentStatus: existing?.paymentStatus === "paid" ? ("paid" as const) : payment, checkedInAt: null };
  batch.push(
    existing
      ? db.update(registrations).set(values).where(eq(registrations.id, entryId))
      : db.insert(registrations).values({ id: entryId, tournamentId, userId: playerId, ...values }),
  );
  batch.push(auditEntry(db, { actorUserId: user.id, action: "registration.added_by_admin", entityType: "registration", entityId: entryId, before: existing ?? null, after: values }));
  await db.batch(batch as [(typeof batch)[number], ...typeof batch]);
  // The invite links the email and sends the activation link; the entry email then goes to the same inbox.
  const invited = inviteEmail ? (await inviteToAccount(env as AuthEnv, db, playerId, inviteEmail, user.id)).ok : false;
  await notifyEntries(env, db, [{ entryId, kind: "confirmed" }]);
  await refresh(tournamentId);
  return { ok: true, invited };
}

async function refresh(tournamentId: string) {
  const db = await getDb();
  const t = await db.select({ slug: tournaments.slug }).from(tournaments).where(eq(tournaments.id, tournamentId)).get();
  revalidatePath(`/admin/tournaments/${tournamentId}/entries`);
  revalidatePath("/admin");
  if (t) revalidatePath(`/tournaments/${t.slug}`);
}
