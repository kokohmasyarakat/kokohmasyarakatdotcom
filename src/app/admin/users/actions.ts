"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sessions, users } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import type { AuthEnv } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { inviteToAccount, type InviteResult } from "@/lib/invite";
import { saveProfile } from "@/lib/profile";
import { emailSchema } from "@/lib/validation";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";
import { isMasterEmail } from "@/lib/master-admin";

export type UserActionResult = { ok: true } | { ok: false; error: "self" | "invalid" };

const input = z.discriminatedUnion("op", [
  z.object({ op: z.literal("ban"), reason: z.string().trim().max(300) }),
  z.object({ op: z.literal("unban") }),
  z.object({ op: z.literal("role"), role: z.enum(["player", "admin"]) }),
]);

/** Ban or unban (banning signs the user out everywhere), promote or demote. Admins cannot act on themselves. */
export async function userAction(userId: string, raw: unknown): Promise<UserActionResult> {
  const { user: me } = await requireAdmin();
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  if (userId === me.id) return { ok: false, error: "self" };
  const db = await getDb();
  const before = await db.select({ email: users.email, role: users.role, banned: users.banned, banReason: users.banReason, deletedAt: users.deletedAt }).from(users).where(eq(users.id, userId)).get();
  if (!before || before.deletedAt) return { ok: false, error: "invalid" };
  const a = parsed.data;
  // Only the master emails can hold the admin role (see master-admin.ts).
  if (a.op === "role" && a.role === "admin" && !isMasterEmail(before.email)) return { ok: false, error: "invalid" };
  const set =
    a.op === "ban" ? { banned: true, banReason: a.reason || null }
    : a.op === "unban" ? { banned: false, banReason: null }
    : { role: a.role };
  const batch = [
    db.update(users).set(set).where(eq(users.id, userId)),
    ...(a.op === "ban" ? [db.delete(sessions).where(eq(sessions.userId, userId))] : []),
    auditEntry(db, { actorUserId: me.id, action: a.op === "role" ? `user.role.${a.role}` : `user.${a.op}`, entityType: "user", entityId: userId, before, after: set }),
  ];
  await db.batch(batch as [(typeof batch)[number], ...typeof batch]);
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/users");
  return { ok: true };
}

/** Admin edit of a player's name, display name, phone and city (same rules as the player's own form). */
export async function adminUpdateProfile(userId: string, input: unknown): Promise<{ ok: true } | { ok: false; error: string }> {
  const { user: me } = await requireAdmin();
  const db = await getDb();
  const target = await db.select({ deletedAt: users.deletedAt }).from(users).where(eq(users.id, userId)).get();
  if (!target || target.deletedAt) return { ok: false, error: "generic" };
  const r = await saveProfile(db, userId, input);
  if (!r.ok) return r;
  await auditEntry(db, { actorUserId: me.id, action: "user.profile.updated", entityType: "user", entityId: userId, before: r.before, after: r.after });
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/users");
  return { ok: true };
}

/** Links an email to a walk-in player and emails them a link to set a password. */
export async function inviteUser(userId: string, email: unknown): Promise<InviteResult> {
  const { user: me } = await requireAdmin();
  const parsed = emailSchema.safeParse(email);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const r = await inviteToAccount((await getEnv()) as AuthEnv, await getDb(), userId, parsed.data, me.id);
  revalidatePath(`/admin/users/${userId}`);
  revalidatePath("/admin/users");
  return r;
}
