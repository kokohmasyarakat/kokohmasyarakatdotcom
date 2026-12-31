// Who may run a live event: the master admins, and the TOs they named for that one tournament.
// A TO has no access to /admin, and nothing here gives them a player's email or phone number.
import "server-only";
import { and, asc, eq, inArray, like, notExists, sql } from "drizzle-orm";
import { redirect } from "next/navigation";
import type { Db } from "@/db";
import { liveStaff, registrations, tournaments, users } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { ACTIVE_STATUSES } from "@/lib/domain/registration-status";
import { isAdmin } from "@/lib/master-admin";
import { getDb } from "@/lib/queries";
import { requireUser } from "@/lib/session";

const usable = and(eq(users.banned, false), sql`${users.deletedAt} is null`);

export async function isOrganizer(db: Db, tournamentId: string, userId: string) {
  const row = await db
    .select({ userId: liveStaff.userId })
    .from(liveStaff)
    .innerJoin(users, eq(users.id, liveStaff.userId))
    .where(and(eq(liveStaff.tournamentId, tournamentId), eq(liveStaff.userId, userId), usable))
    .get();
  return Boolean(row);
}

/** Every organizer page and action must call this; hiding links is not security. */
export async function requireOrganizer(tournamentId: string) {
  const session = await requireUser(`/organizer/${tournamentId}`);
  if (!isAdmin(session.user) && !(await isOrganizer(await getDb(), tournamentId, session.user.id))) redirect("/");
  return session;
}

/** The TOs of a tournament, for the master admins. */
export const organizersOf = (db: Db, tournamentId: string) =>
  db.select({ id: users.id, displayName: users.displayName, name: users.name }).from(liveStaff).innerJoin(users, eq(users.id, liveStaff.userId)).where(eq(liveStaff.tournamentId, tournamentId)).orderBy(asc(users.displayName));

/** Names a TO or takes the role away. False when the account or tournament cannot be used. */
export async function setOrganizer(db: Db, a: { tournamentId: string; userId: string; actorUserId: string; on: boolean }) {
  const [[t], [u]] = await db.batch([
    db.select({ id: tournaments.id }).from(tournaments).where(eq(tournaments.id, a.tournamentId)),
    db.select({ id: users.id }).from(users).where(and(eq(users.id, a.userId), usable)),
  ]);
  if (!t || (a.on && !u)) return false;
  await db.batch([
    a.on
      ? db.insert(liveStaff).values({ tournamentId: a.tournamentId, userId: a.userId }).onConflictDoNothing()
      : db.delete(liveStaff).where(and(eq(liveStaff.tournamentId, a.tournamentId), eq(liveStaff.userId, a.userId))),
    auditEntry(db, { actorUserId: a.actorUserId, action: a.on ? "live.organizer.added" : "live.organizer.removed", entityType: "tournament", entityId: a.tournamentId, after: { userId: a.userId } }),
  ]);
  return true;
}

/** The tournaments an account was named TO of and that are still to be played. */
export const tournamentsToRun = (db: Db, userId: string) =>
  db
    .select({ id: tournaments.id, name: tournaments.name, startsAt: tournaments.startsAt })
    .from(liveStaff)
    .innerJoin(tournaments, eq(tournaments.id, liveStaff.tournamentId))
    .where(and(eq(liveStaff.userId, userId), inArray(tournaments.status, ["published", "registration_open", "registration_closed", "in_progress"])))
    .orderBy(asc(tournaments.startsAt));

/** Confirmed entries by display name only. */
export const confirmedEntrants = (db: Db, tournamentId: string) =>
  db
    .select({ id: users.id, displayName: users.displayName, checkedIn: sql<number>`${registrations.checkedInAt} is not null` })
    .from(registrations)
    .innerJoin(users, eq(users.id, registrations.userId))
    .where(and(eq(registrations.tournamentId, tournamentId), eq(registrations.status, "confirmed")))
    .orderBy(sql`lower(${users.displayName})`);

export const displayNames = (db: Db, userIds: string[]) =>
  // One JSON value instead of one bound value per player: D1 allows 100.
  db.select({ id: users.id, displayName: users.displayName }).from(users).where(sql`${users.id} in (select value from json_each(${JSON.stringify(userIds)}))`);

const notEntered = (db: Db, tournamentId: string) =>
  notExists(db.select({ x: sql`1` }).from(registrations).where(and(eq(registrations.userId, users.id), eq(registrations.tournamentId, tournamentId), inArray(registrations.status, [...ACTIVE_STATUSES]))));

/** Accounts a TO can add at the door, by display name (the name that is already public). */
export async function findAccounts(db: Db, tournamentId: string, query: string) {
  const q = query.trim().toLowerCase().slice(0, 60).replace(/[%\\]/g, "");
  if (q.length < 2) return [];
  return db
    .select({ id: users.id, displayName: users.displayName })
    .from(users)
    .where(and(usable, like(sql`replace(lower(${users.displayName}), '_', ' ')`, `%${q.replace(/_/g, " ")}%`), notEntered(db, tournamentId)))
    .orderBy(sql`lower(${users.displayName})`)
    .limit(10);
}

/** Whether an account can be added by a TO: not banned, not deleted. */
export const canBeAdded = async (db: Db, userId: string) => Boolean(await db.select({ id: users.id }).from(users).where(and(eq(users.id, userId), usable)).get());

/** Checks a confirmed player in or out. False when they have no confirmed entry here. */
export async function setCheckedIn(db: Db, a: { tournamentId: string; userId: string; actorUserId: string; checkedIn: boolean }) {
  const entry = await db
    .select({ id: registrations.id, checkedInAt: registrations.checkedInAt })
    .from(registrations)
    .where(and(eq(registrations.tournamentId, a.tournamentId), eq(registrations.userId, a.userId), eq(registrations.status, "confirmed")))
    .get();
  if (!entry) return false;
  const after = { checkedInAt: a.checkedIn ? new Date() : null };
  await db.batch([
    db.update(registrations).set(after).where(eq(registrations.id, entry.id)),
    auditEntry(db, { actorUserId: a.actorUserId, action: "registration.checkin", entityType: "registration", entityId: entry.id, before: { checkedInAt: entry.checkedInAt }, after }),
  ]);
  return true;
}
