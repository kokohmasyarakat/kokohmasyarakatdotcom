"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createDb } from "@/db";
import { accounts, sessions, users } from "@/db/schema";
import { deleteTrackingQueries } from "@/lib/analytics/store";
import { notifyEntries } from "@/lib/entry-notify";
import { getEnv } from "@/lib/env";
import { getAuth } from "@/lib/session";
import { saveProfile } from "@/lib/profile";
import { withdrawUpcoming } from "@/lib/registration";
import type { ProfileInput } from "@/lib/validation";

export type ActionResult = { ok: true } | { ok: false; error: string; field?: keyof ProfileInput };

async function currentUserId() {
  const session = await (await getAuth()).api.getSession({ headers: await headers() });
  if (!session) redirect("/login?next=/me");
  return session.user.id;
}

/** Updates only the signed-in player's own profile; validated on the server with the same Zod schema as the form. */
export async function updateProfile(input: unknown): Promise<ActionResult> {
  const userId = await currentUserId();
  const r = await saveProfile(createDb((await getEnv()).DB), userId, input);
  return r.ok ? { ok: true } : r;
}

/**
 * Account deletion anonymises instead of deleting (BRIEF 5.1): personal fields are cleared and
 * the player shows as "Former player", but registrations and results stay so leaderboards hold.
 */
export async function deleteAccount(confirmation: string): Promise<ActionResult> {
  if (!["DELETE", "HAPUS"].includes(confirmation.trim().toUpperCase())) return { ok: false, error: "required" };
  const userId = await currentUserId();
  const env = await getEnv();
  const db = createDb(env.DB);
  const user = await db.select({ image: users.image }).from(users).where(eq(users.id, userId)).get();
  const short = userId.replace(/-/g, "").slice(0, 10);
  await db.batch([
    db
      .update(users)
      .set({
        name: "Former player",
        displayName: `former.${short}`,
        email: `deleted+${userId}@deleted.invalid`,
        emailVerified: false,
        image: null,
        phone: null,
        city: null,
        deletedAt: new Date(),
        banned: true,
        banReason: "account deleted",
      })
      .where(eq(users.id, userId)),
    db.delete(sessions).where(eq(sessions.userId, userId)),
    db.delete(accounts).where(eq(accounts.userId, userId)),
    // Page views, linked browsers and consent records go with the account (UU PDP erasure).
    ...deleteTrackingQueries(db, userId),
  ]);
  // Otherwise the former player keeps holding a seat and the waitlist never moves.
  const promoted = await withdrawUpcoming(env.DB, { userId, now: Date.now() });
  await notifyEntries(env, db, promoted.map((p) => ({ entryId: p.id, kind: p.status === "confirmed" ? "promoted" : "promotedPending" })));
  const key = user?.image?.match(/(avatars\/[^?#]+)$/)?.[1];
  if (key) await env.MEDIA.delete(key);
  redirect("/");
}
