"use server";

import { and, eq, ne, sql } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createDb } from "@/db";
import { accounts, sessions, users } from "@/db/schema";
import { getEnv } from "@/lib/env";
import { getAuth } from "@/lib/session";
import { profileSchema, type ProfileInput } from "@/lib/validation";

export type ActionResult = { ok: true } | { ok: false; error: string; field?: keyof ProfileInput };

async function currentUserId() {
  const session = await (await getAuth()).api.getSession({ headers: await headers() });
  if (!session) redirect("/login?next=/me");
  return session.user.id;
}

/** Updates only the signed-in player's own profile; validated on the server with the same Zod schema as the form. */
export async function updateProfile(input: unknown): Promise<ActionResult> {
  const userId = await currentUserId();
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0] as keyof ProfileInput | undefined;
    return { ok: false, error: field ?? "generic", field };
  }
  const { name, displayName, phone, city } = parsed.data;
  const db = createDb((await getEnv()).DB);
  const taken = await db
    .select({ id: users.id })
    .from(users)
    .where(and(sql`lower(${users.displayName}) = lower(${displayName})`, ne(users.id, userId)))
    .get();
  if (taken) return { ok: false, error: "displayNameTaken", field: "displayName" };
  await db
    .update(users)
    .set({ name, displayName, phone: phone ?? null, city: city ?? null })
    .where(eq(users.id, userId));
  return { ok: true };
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
  ]);
  const key = user?.image?.match(/(avatars\/[^?#]+)$/)?.[1];
  if (key) await env.MEDIA.delete(key);
  redirect("/");
}
