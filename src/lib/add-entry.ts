import "server-only";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import { registrations, tournaments, users } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import type { AuthEnv } from "@/lib/auth";
import { isActive } from "@/lib/domain/registration-status";
import { notifyEntries } from "@/lib/entry-notify";
import type { AppEnv } from "@/lib/env";
import { inviteToAccount } from "@/lib/invite";
import { displayNameSchema, emailSchema, fullNameSchema } from "@/lib/validation";

export type AddPlayerError = "noUser" | "already" | "displayNameTaken" | "emailTaken" | "invalid";
export type AddPlayerResult = { ok: true; invited?: boolean } | { ok: false; error: AddPlayerError };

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
 * address. Capacity is not checked, on purpose. Callers check who may do this.
 */
export async function addEntry(
  env: AppEnv, db: Db, actorUserId: string, tournamentId: string, input: unknown, opts: { checkedIn?: boolean } = {},
): Promise<{ ok: true; userId: string; invited: boolean } | { ok: false; error: AddPlayerError }> {
  const parsed = addInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: "invalid" };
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
    batch.push(auditEntry(db, { actorUserId, action: "user.walkin.created", entityType: "user", entityId: playerId, after: { name, displayName } }));
  }

  const existing = await db.select().from(registrations).where(and(eq(registrations.tournamentId, tournamentId), eq(registrations.userId, playerId))).get();
  if (existing && isActive(existing.status)) return { ok: false, error: "already" };
  const entryId = existing?.id ?? crypto.randomUUID();
  const values = { status: "confirmed" as const, waitlistPosition: null, paymentStatus: existing?.paymentStatus === "paid" ? ("paid" as const) : payment, checkedInAt: opts.checkedIn ? new Date() : null };
  batch.push(
    existing
      ? db.update(registrations).set(values).where(eq(registrations.id, entryId))
      : db.insert(registrations).values({ id: entryId, tournamentId, userId: playerId, ...values }),
  );
  batch.push(auditEntry(db, { actorUserId, action: "registration.added_by_admin", entityType: "registration", entityId: entryId, before: existing ?? null, after: values }));
  await db.batch(batch as [(typeof batch)[number], ...typeof batch]);
  // The invite links the email and sends the activation link; the entry email then goes to the same inbox.
  const invited = inviteEmail ? (await inviteToAccount(env as AuthEnv, db, playerId, inviteEmail, actorUserId)).ok : false;
  await notifyEntries(env, db, [{ entryId, kind: "confirmed" }]);
  return { ok: true, userId: playerId, invited };
}
