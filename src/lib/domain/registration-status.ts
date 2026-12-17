import { REGISTRATION_STATUSES } from "@/db/schema";

export type RegistrationStatus = (typeof REGISTRATION_STATUSES)[number];

/** Entries that hold (or wait for) a place. */
export const ACTIVE_STATUSES = ["pending", "confirmed", "waitlisted"] as const satisfies readonly RegistrationStatus[];
export const isActive = (s: RegistrationStatus) => (ACTIVE_STATUSES as readonly string[]).includes(s);

/**
 * Status changes an admin may make on the entries page. Withdrawn belongs to the player (they can
 * join again while registration is open; the admin can re-add them with "Add player").
 */
export const ADMIN_TRANSITIONS: Record<RegistrationStatus, readonly RegistrationStatus[]> = {
  pending: ["confirmed", "waitlisted", "rejected"],
  confirmed: ["waitlisted", "rejected", "no_show"],
  waitlisted: ["confirmed", "rejected"],
  rejected: ["pending"],
  no_show: ["confirmed"],
  withdrawn: [],
};

export const canAdminTransition = (from: RegistrationStatus, to: RegistrationStatus) => ADMIN_TRANSITIONS[from].includes(to);

/** A player may withdraw an active entry (and only while registration is open; see joinState). */
export const canPlayerWithdraw = (s: RegistrationStatus) => isActive(s);

/**
 * A confirmed player leaving before the event frees a place, so the waitlist moves up. A no-show
 * happens at the event itself, so it does not.
 */
export const freesPlace = (from: RegistrationStatus, to: RegistrationStatus) =>
  from === "confirmed" && (to === "rejected" || to === "waitlisted" || to === "withdrawn");

export type JoinOutcome = "confirmed" | "pending" | "waitlisted" | "full";

/**
 * What a new entry becomes. The same rule runs inside the single SQL statement in
 * src/lib/registration.ts, which is what actually decides; this copy drives the UI.
 */
export function joinOutcome(t: { capacity: number | null; confirmed: number; requiresApproval: boolean; waitlistEnabled: boolean }): JoinOutcome {
  const full = t.capacity !== null && t.confirmed >= t.capacity;
  if (full) return t.waitlistEnabled ? "waitlisted" : "full";
  return t.requiresApproval ? "pending" : "confirmed";
}

export type JoinBlocker = "login" | "unverified" | "banned" | "not_open" | "not_yet" | "closed" | "full";

/** Why the Join button is not offered, or null when it is. */
export function joinBlocker(args: {
  user: { emailVerified: boolean; banned: boolean | null } | null;
  tournament: { status: string; startsAt: Date; registrationOpensAt: Date | null; registrationClosesAt: Date | null; capacity: number | null; requiresApproval: boolean; waitlistEnabled: boolean };
  confirmed: number;
  now: Date;
}): JoinBlocker | null {
  const { user, tournament: t, now } = args;
  if (t.status !== "registration_open") return "not_open";
  if (t.registrationOpensAt && now < t.registrationOpensAt) return "not_yet";
  // Matches joinStatement: once the event starts, only an admin can add a player.
  if ((t.registrationClosesAt && now >= t.registrationClosesAt) || now >= t.startsAt) return "closed";
  if (joinOutcome({ ...t, confirmed: args.confirmed }) === "full") return "full";
  if (!user) return "login";
  if (user.banned) return "banned";
  if (!user.emailVerified) return "unverified";
  return null;
}

/** Whether a player may still withdraw: registration must still be open and the event not started (BRIEF 5.3). */
export function withdrawOpen(t: { status: string; startsAt: Date; registrationClosesAt: Date | null }, now: Date) {
  return t.status === "registration_open" && now < t.startsAt && (!t.registrationClosesAt || now < t.registrationClosesAt);
}

/** Most entries one bulk admin call takes; the entries page sends bigger selections in several calls. */
export const BULK_CHUNK = 100;
