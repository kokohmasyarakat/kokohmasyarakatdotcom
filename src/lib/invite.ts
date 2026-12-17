import "server-only";
import { and, count, eq, ne, sql } from "drizzle-orm";
import type { createDb } from "@/db";
import { accounts, users } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { createAuth, type AuthEnv } from "@/lib/auth";
import { accountInviteMessage } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/send";

type Db = ReturnType<typeof createDb>;
const INVITE_DAYS = 7;

/** A player without any way to log in yet (no password, no Google): a walk-in the admin added. */
export async function canInvite(db: Db, userId: string) {
  const [row] = await db.select({ n: count() }).from(accounts).where(eq(accounts.userId, userId));
  return (row?.n ?? 0) === 0;
}

export type InviteResult = { ok: true } | { ok: false; error: "emailTaken" | "hasLogin" | "invalid" };

/**
 * Links an email to a player who has no login and emails them a link to set a password. The link
 * is a Better Auth reset-password token, so the normal reset page finishes the job; setting the
 * password marks the email confirmed (see onPasswordReset in auth.ts).
 */
export async function inviteToAccount(env: AuthEnv, db: Db, userId: string, rawEmail: string, actorUserId: string): Promise<InviteResult> {
  const email = rawEmail.trim().toLowerCase();
  const u = await db.select({ email: users.email, displayName: users.displayName, deletedAt: users.deletedAt }).from(users).where(eq(users.id, userId)).get();
  if (!u || u.deletedAt) return { ok: false, error: "invalid" };
  if (!(await canInvite(db, userId))) return { ok: false, error: "hasLogin" };
  const taken = await db.select({ id: users.id }).from(users).where(and(sql`lower(${users.email}) = ${email}`, ne(users.id, userId))).get();
  if (taken) return { ok: false, error: "emailTaken" };

  await db.batch([
    db.update(users).set({ email, emailVerified: false }).where(eq(users.id, userId)),
    auditEntry(db, { actorUserId, action: "user.invited", entityType: "user", entityId: userId, before: { email: u.email }, after: { email } }),
  ]);
  const token = crypto.randomUUID().replace(/-/g, "");
  const ctx = await createAuth(env).$context;
  await ctx.internalAdapter.createVerificationValue({
    value: userId,
    identifier: `reset-password:${token}`,
    expiresAt: new Date(Date.now() + INVITE_DAYS * 24 * 3600 * 1000),
  });
  const url = `${env.AUTH_URL.replace(/\/$/, "")}/reset-password?token=${token}&invite=1`;
  await sendEmail(env, accountInviteMessage(email, { displayName: u.displayName, url }));
  return { ok: true };
}
