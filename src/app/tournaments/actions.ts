"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { z } from "zod";
import { registrations, tournaments } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { notifyEntries } from "@/lib/entry-notify";
import { readCookie } from "@/lib/analytics/consent";
import { entryEventId, sendMetaEvent } from "@/lib/analytics/capi";
import { getEnv, getExecutionContext } from "@/lib/env";
import { checkRateLimit } from "@/lib/rate-limit";
import { join, withdraw } from "@/lib/registration";
import { getDb } from "@/lib/queries";
import { getAuth } from "@/lib/session";

export type JoinActionResult =
  | { ok: true; status: "confirmed" | "pending" | "waitlisted"; eventId: string }
  | { ok: false; error: "login" | "unverified" | "banned" | "rules" | "rateLimited" | "unavailable" | "already" | "generic" };

const joinInput = z.object({
  tournamentId: z.string().uuid(),
  acceptRules: z.literal(true),
  note: z.string().trim().max(300).optional(),
});

async function currentUser() {
  const session = await (await getAuth()).api.getSession({ headers: await headers() });
  return session?.user ?? null;
}

/**
 * Joins the signed-in, verified player to a tournament. The capacity and waitlist decision is
 * made inside one SQL statement (src/lib/registration.ts), so parallel clicks cannot overfill it.
 */
export async function joinTournament(input: unknown): Promise<JoinActionResult> {
  const user = await currentUser();
  if (!user) return { ok: false, error: "login" };
  if (user.banned) return { ok: false, error: "banned" };
  if (!user.emailVerified) return { ok: false, error: "unverified" };
  const parsed = joinInput.safeParse(input);
  if (!parsed.success) return { ok: false, error: parsed.error.issues.some((i) => i.path[0] === "acceptRules") ? "rules" : "generic" };

  const env = await getEnv();
  if (!(await checkRateLimit(env.AUTH_RATE_LIMIT, [`join:user:${user.id}`]))) return { ok: false, error: "rateLimited" };

  const db = await getDb();
  const { tournamentId, note } = parsed.data;
  const result = await join(env.DB, { id: crypto.randomUUID(), tournamentId, userId: user.id, note: note || null, now: Date.now() });
  if (!result) {
    const existing = await db
      .select({ status: registrations.status })
      .from(registrations)
      .where(and(eq(registrations.tournamentId, tournamentId), eq(registrations.userId, user.id)))
      .get();
    return { ok: false, error: existing && existing.status !== "withdrawn" ? "already" : "unavailable" };
  }

  const entry = (await db
    .select({ id: registrations.id })
    .from(registrations)
    .where(and(eq(registrations.tournamentId, tournamentId), eq(registrations.userId, user.id)))
    .get())!;
  await db.batch([auditEntry(db, { actorUserId: user.id, action: `registration.joined.${result.status}`, entityType: "registration", entityId: entry.id, after: result })]);
  await notifyEntries(env, db, [{ entryId: entry.id, kind: result.status }]);
  const eventId = await entryEventId(entry.id);
  const h = await headers();
  const cookie = h.get("cookie");
  (await getExecutionContext()).waitUntil(
    sendMetaEvent(env as typeof env & { META_CAPI_TOKEN?: string }, {
      name: "Lead",
      eventId,
      url: `${env.AUTH_URL.replace(/\/$/, "")}/tournaments`,
      email: user.email,
      userId: user.id,
      userAgent: h.get("user-agent"),
      fbp: readCookie(cookie, "_fbp"),
      fbc: readCookie(cookie, "_fbc"),
    }).catch((e) => console.warn("[capi]", e)),
  );
  await refresh(tournamentId);
  return { ok: true, status: result.status, eventId };
}

export type WithdrawResult = { ok: true } | { ok: false; error: "login" | "closed" | "generic" };

/** Withdraws the signed-in player's own entry while registration is open; the waitlist moves up. */
export async function withdrawFromTournament(tournamentId: string): Promise<WithdrawResult> {
  const user = await currentUser();
  if (!user) return { ok: false, error: "login" };
  if (!z.string().uuid().safeParse(tournamentId).success) return { ok: false, error: "generic" };
  const env = await getEnv();
  const db = await getDb();
  const r = await withdraw(env.DB, { tournamentId, userId: user.id, now: Date.now() });
  if (!r.withdrawn || !r.entryId) return { ok: false, error: "closed" };

  const audits = [auditEntry(db, { actorUserId: user.id, action: "registration.withdrawn", entityType: "registration", entityId: r.entryId })];
  if (r.promoted)
    audits.push(auditEntry(db, { actorUserId: user.id, action: `registration.promoted.${r.promoted.status}`, entityType: "registration", entityId: r.promoted.id, after: { status: r.promoted.status } }));
  await db.batch(audits as [(typeof audits)[number], ...typeof audits]);
  if (r.promoted) await notifyEntries(env, db, [{ entryId: r.promoted.id, kind: r.promoted.status === "confirmed" ? "promoted" : "promotedPending" }]);
  await refresh(tournamentId);
  return { ok: true };
}

async function refresh(tournamentId: string) {
  const db = await getDb();
  const t = await db.select({ slug: tournaments.slug }).from(tournaments).where(eq(tournaments.id, tournamentId)).get();
  if (t) revalidatePath(`/tournaments/${t.slug}`);
  revalidatePath("/me/tournaments");
  revalidatePath("/tournaments");
  revalidatePath("/");
}
