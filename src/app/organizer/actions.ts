"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { liveEvents, MAX_SWISS_ROUNDS, ROUND_STAGES, tournaments } from "@/db/schema";
import { addEntry, type AddPlayerError } from "@/lib/add-entry";
import { getEnv } from "@/lib/env";
import {
  addLivePlayer, createLiveRound, enterLiveResult, type LiveError, lockLiveEvent, publishLiveRound, regenerateLiveRound, removeCutRound,
  setLiveFormat, setLivePlayerDropped, setRoundTimer, startLiveEvent, swapLivePlayers, unlockLiveEvent,
} from "@/lib/live-events";
import { canBeAdded, findAccounts, requireOrganizer, setCheckedIn } from "@/lib/organizer";
import { getDb } from "@/lib/queries";

export type OrganizerError = LiveError | AddPlayerError | "notRunning";
export type OrganizerResult = { ok: true } | { ok: false; error: OrganizerError };

const id = z.string().min(1).max(100);
const stage = z.enum(ROUND_STAGES);
const round = z.number().int().min(1).max(MAX_SWISS_ROUNDS);
const topCut = z.union([z.literal(0), z.literal(2), z.literal(4), z.literal(8)]);
const winner = z.enum(["a", "b"]);
const games = z.number().int().min(0).max(2);
/** The shape only; whether the score is possible is checked by the rules (isValidResult). */
const result = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("win"), winner, games: z.tuple([games, games]).readonly() }),
  z.object({ kind: z.literal("wo"), winner }),
  z.object({ kind: z.literal("double_loss") }),
  z.object({ kind: z.literal("double_wo") }),
]);

/** Before the start and during the event. */
const doorOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("checkin"), userId: id, checkedIn: z.boolean() }),
  z.object({ op: z.literal("add"), userId: id }),
  z.object({ op: z.literal("walkin"), name: z.string(), displayName: z.string() }),
]);
const startOp = z.object({ op: z.literal("start"), bestOf: z.union([z.literal(1), z.literal(3)]), rounds: round, topCut, thirdPlaceMatch: z.boolean() });
/** Only while the tournament is in progress. */
const liveOp = z.discriminatedUnion("op", [
  z.object({ op: z.literal("format"), rounds: round, topCut, thirdPlaceMatch: z.boolean() }),
  z.object({ op: z.literal("create"), stage, round }),
  z.object({ op: z.literal("redraw"), round, attempt: z.number().int().min(1) }),
  z.object({ op: z.literal("swap"), round, playerX: id, playerY: id }),
  z.object({ op: z.literal("publish"), stage, round }),
  z.object({ op: z.literal("removeCut"), round }),
  z.object({ op: z.literal("timer"), stage, round, minutes: z.number().int().min(1).max(180).nullable() }),
  z.object({ op: z.literal("result"), matchId: id, seen: result.nullable(), result: result.nullable() }),
  z.object({ op: z.literal("drop"), userId: id, dropped: z.boolean() }),
  z.object({ op: z.literal("late"), userId: id }),
  z.object({ op: z.literal("lock") }),
  z.object({ op: z.literal("unlock") }),
]);
const input = z.union([startOp, doorOp, liveOp]);
export type OrganizerInput = z.input<typeof input>;

/** Every change a TO makes to the one tournament they run. */
export async function organizerAction(tournamentId: string, raw: OrganizerInput): Promise<OrganizerResult> {
  if (!id.safeParse(tournamentId).success) return { ok: false, error: "invalid" };
  const { user } = await requireOrganizer(tournamentId);
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const a = parsed.data;
  const db = await getDb();
  const target = { tournamentId, actorUserId: user.id };
  if (a.op === "start") return startLiveEvent(db, { ...target, ...a, seed: crypto.randomUUID() });

  const t = await db
    .select({ status: tournaments.status, live: liveEvents.tournamentId })
    .from(tournaments)
    .leftJoin(liveEvents, eq(liveEvents.tournamentId, tournaments.id))
    .where(eq(tournaments.id, tournamentId))
    .get();
  if (!t) return { ok: false, error: "notFound" };
  // A cancelled or completed tournament is closed for the TO as well.
  const beforeStart = !t.live && ["registration_open", "registration_closed"].includes(t.status);
  const door = a.op === "checkin" || a.op === "add" || a.op === "walkin";
  if (t.status !== "in_progress" && !(door && beforeStart)) return { ok: false, error: "notRunning" };

  switch (a.op) {
    case "checkin":
      return (await setCheckedIn(db, { ...target, ...a })) ? { ok: true } : { ok: false, error: "notFound" };
    case "add":
    case "walkin": {
      if (a.op === "add" && !(await canBeAdded(db, a.userId))) return { ok: false, error: "noUser" };
      // They are at the door, so they are checked in too.
      const added = await addEntry(await getEnv(), db, user.id, tournamentId, a.op === "add" ? { mode: "existing", userId: a.userId } : { mode: "walkin", name: a.name, displayName: a.displayName }, { checkedIn: true });
      if (!added.ok) return added;
      return t.live ? addLivePlayer(db, { ...target, userId: added.userId }) : { ok: true };
    }
    case "late":
      if (!(await setCheckedIn(db, { ...target, userId: a.userId, checkedIn: true }))) return { ok: false, error: "notFound" };
      return addLivePlayer(db, { ...target, userId: a.userId });
    case "format": return setLiveFormat(db, { ...target, ...a });
    case "create": return createLiveRound(db, { ...target, ...a });
    case "redraw": return regenerateLiveRound(db, { ...target, ...a });
    case "swap": return swapLivePlayers(db, { ...target, ...a });
    case "publish": return publishLiveRound(db, { ...target, ...a });
    case "removeCut": return removeCutRound(db, { ...target, ...a });
    case "timer": return setRoundTimer(db, { ...target, stage: a.stage, round: a.round, endsAt: a.minutes === null ? null : new Date(Date.now() + a.minutes * 60_000) });
    case "result": return enterLiveResult(db, { ...target, ...a });
    case "drop": return setLivePlayerDropped(db, { ...target, ...a });
    case "lock": return lockLiveEvent(db, target);
    case "unlock": return unlockLiveEvent(db, target);
  }
}

/** Accounts to add at the door: display names only, never an email. */
export async function searchAccounts(tournamentId: string, query: string): Promise<{ id: string; displayName: string }[]> {
  if (!id.safeParse(tournamentId).success) return [];
  await requireOrganizer(tournamentId);
  return findAccounts(await getDb(), tournamentId, String(query ?? ""));
}
