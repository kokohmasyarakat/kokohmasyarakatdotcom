import "server-only";
import { and, eq, ne, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { users } from "@/db/schema";
import { profileSchema, type ProfileInput } from "@/lib/validation";

export type ProfileResult = { ok: true; before: unknown; after: unknown } | { ok: false; error: string; field?: keyof ProfileInput };

/** Validates and saves a player's profile; used by the player (/me) and by admins. */
export async function saveProfile(db: Db, userId: string, input: unknown): Promise<ProfileResult> {
  const parsed = profileSchema.safeParse(input);
  if (!parsed.success) {
    const field = parsed.error.issues[0]?.path[0] as keyof ProfileInput | undefined;
    return { ok: false, error: field ?? "generic", field };
  }
  const { name, displayName, phone, city } = parsed.data;
  const taken = await db
    .select({ id: users.id })
    .from(users)
    .where(and(sql`lower(${users.displayName}) = lower(${displayName})`, ne(users.id, userId)))
    .get();
  if (taken) return { ok: false, error: "displayNameTaken", field: "displayName" };
  const before = await db.select({ name: users.name, displayName: users.displayName, phone: users.phone, city: users.city }).from(users).where(eq(users.id, userId)).get();
  const after = { name, displayName, phone: phone ?? null, city: city ?? null };
  await db.update(users).set(after).where(eq(users.id, userId));
  return { ok: true, before, after };
}
