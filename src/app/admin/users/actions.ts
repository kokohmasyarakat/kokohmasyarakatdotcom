"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sessions, users } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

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
  const before = await db.select({ role: users.role, banned: users.banned, banReason: users.banReason, deletedAt: users.deletedAt }).from(users).where(eq(users.id, userId)).get();
  if (!before || before.deletedAt) return { ok: false, error: "invalid" };
  const a = parsed.data;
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
