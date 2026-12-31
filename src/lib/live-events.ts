// The database side of a live event: every change a TO makes. The rules are in src/lib/tournament/.
//
// D1 has no interactive transactions, and in a batch a conditional UPDATE that matches nothing does
// not stop the statements after it. So a change reads the event with its version, decides, and writes
// one batch that starts by raising that version; if someone else changed the event in between, the
// version check fails, the whole batch is undone, and the change is decided again on the new state.
// That is why each change names its target (create round 3, not "the next round"): done twice, the
// second one finds its work already there.
//
// Callers check who may run the event. tournaments.updated_at is left alone between the start and the
// lock, because the league leaderboard cache is rebuilt whenever it moves.
import "server-only";
import { and, asc, count, eq, isNotNull, type SQL, sql } from "drizzle-orm";
import type { BatchItem } from "drizzle-orm/batch";
import type { Db } from "@/db";
import { liveEvents, liveMatches, livePlayers, liveRounds, MAX_SWISS_ROUNDS, registrations, results, type RoundStage, tournaments } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { checkResults } from "@/lib/domain/results-input";
import { saveResultsStatements } from "@/lib/save-results";
import { leagueResults } from "@/lib/tournament/league-result";
import { computeStandings, isValidResult, type BestOf, type Match, type MatchResult, missedRounds, pairRound, sideWins } from "@/lib/tournament/swiss";
import { resultKey } from "@/lib/tournament/result-options";
import { cutFinished, firstCutRound, nextCutRound, type TopCut } from "@/lib/tournament/top-cut";

export type LiveEventRow = typeof liveEvents.$inferSelect;
export type LiveRoundRow = typeof liveRounds.$inferSelect;
export type LiveMatchRow = typeof liveMatches.$inferSelect;
export type LiveState = {
  event: LiveEventRow;
  players: (typeof livePlayers.$inferSelect)[];
  rounds: LiveRoundRow[];
  matches: LiveMatchRow[];
};

export type LiveError =
  | "notFound"
  /** Someone else changed this at the same time; the screen is out of date. */
  | "changed"
  | "exists"
  /** Not possible at this point of the event. */
  | "stage"
  | "unfinished"
  | "hasResults"
  /** The league results are published, so the event stays as it is. */
  | "published"
  | "tooFewPlayers"
  | "invalid";
export type LiveResult = { ok: true } | { ok: false; error: LiveError };

export type LiveFormat = { bestOf: BestOf; rounds: number; topCut: TopCut; thirdPlaceMatch: boolean };
type Target = { tournamentId: string; actorUserId: string };
type RoundTarget = Target & { stage: RoundStage; round: number };

const MIN_PLAYERS = 4;
const ATTEMPTS = 10;
const fail = (error: LiveError) => ({ ok: false, error }) as const;

/** The whole event, read in one transaction. Null when the tournament is not run live. */
export async function loadLiveEvent(db: Db, tournamentId: string): Promise<LiveState | null> {
  const [events, players, rounds, matches] = await db.batch([
    db.select().from(liveEvents).where(eq(liveEvents.tournamentId, tournamentId)),
    db.select().from(livePlayers).where(eq(livePlayers.tournamentId, tournamentId)),
    db.select().from(liveRounds).where(eq(liveRounds.tournamentId, tournamentId)).orderBy(asc(liveRounds.round)),
    db.select().from(liveMatches).where(eq(liveMatches.tournamentId, tournamentId)).orderBy(asc(liveMatches.round), asc(liveMatches.tableNo)),
  ]);
  return events[0] ? { event: events[0], players, rounds, matches } : null;
}

/** The event with only what players may see: the published rounds. */
export function publishedState(s: LiveState): LiveState {
  const rounds = s.rounds.filter((r) => r.status === "published");
  return { ...s, rounds, matches: s.matches.filter((m) => rounds.some((r) => r.stage === m.stage && r.round === m.round)) };
}

/** The event as the rules engine takes it. */
export function engineInput(s: LiveState) {
  const of = (stage: RoundStage): Match[] =>
    s.matches.filter((m) => m.stage === stage).map((m) => ({ round: m.round, table: m.tableNo, a: m.playerA, b: m.playerB, result: m.result }));
  return { players: s.players.map((p) => ({ id: p.userId, dropped: p.dropped })), swiss: of("swiss"), cut: of("top_cut"), bestOf: s.event.bestOf, seed: s.event.seed };
}

type Change = {
  action: string;
  before?: unknown;
  after?: unknown;
  /** Changes to the event row itself. */
  set?: Partial<Pick<LiveEventRow, "stage" | "rounds" | "topCut" | "thirdPlaceMatch">>;
  statements?: BatchItem<"sqlite">[];
  /** Must still be true when the batch runs, for what is outside the live event. */
  onlyIf?: SQL;
};

/** Everything an error says, including the database error Drizzle wraps. */
const messageOf = (e: unknown): string => (e instanceof Error ? `${e.message} ${messageOf(e.cause)}` : "");

/** Decides a change on the current state and writes it with its audit entry, all or nothing. Only unlocking works on a locked event. */
async function change(db: Db, target: Target, decide: (s: LiveState) => Change | LiveError | Promise<Change | LiveError>, locked = false): Promise<LiveResult> {
  const { tournamentId, actorUserId } = target;
  for (let attempt = 0; attempt < ATTEMPTS; attempt++) {
    const state = await loadLiveEvent(db, tournamentId);
    if (!state) return fail("notFound");
    if ((state.event.stage === "locked") !== locked) return fail("stage");
    const c = await decide(state);
    if (typeof c === "string") return fail(c);
    const raiseVersion = sql<number>`case when ${liveEvents.version} = ${state.event.version} and ${c.onlyIf ?? sql`1`} then ${liveEvents.version} + 1 else -1 end`;
    try {
      await db.batch([
        db.update(liveEvents).set({ ...c.set, version: raiseVersion }).where(eq(liveEvents.tournamentId, tournamentId)),
        ...(c.statements ?? []),
        auditEntry(db, { actorUserId, action: `live.${c.action}`, entityType: "tournament", entityId: tournamentId, before: c.before, after: c.after }),
      ]);
      return { ok: true };
    } catch (e) {
      if (!messageOf(e).includes("live_events_version_check")) throw e;
    }
  }
  return fail("changed");
}

const roundsOf = (s: LiveState, stage: RoundStage) => s.rounds.filter((r) => r.stage === stage);
const matchesOf = (s: LiveState, stage: RoundStage, round: number) => s.matches.filter((m) => m.stage === stage && m.round === round);
/** A result someone entered, as opposed to a bye or a missed round. */
const isEntered = (m: LiveMatchRow) => m.playerB !== null && m.result !== null;
const activePlayers = (s: LiveState) => s.players.filter((p) => !p.dropped).length;
/** Published, with every result in. */
const isFinished = (s: LiveState, r: LiveRoundRow) => r.status === "published" && matchesOf(s, r.stage, r.round).every((m) => m.result !== null);

const matchValues = (t: { tournamentId: string; stage: RoundStage }, m: Match) => ({
  tournamentId: t.tournamentId, stage: t.stage, round: m.round, tableNo: m.table, playerA: m.a, playerB: m.b, result: m.result,
});
// One statement per match: D1 allows at most 100 bound values per statement.
const insertMatches = (db: Db, t: { tournamentId: string; stage: RoundStage }, matches: Match[]) => matches.map((m) => db.insert(liveMatches).values(matchValues(t, m)));
const ofRound = (t: { tournamentId: string; stage: RoundStage; round: number }) => ({
  round: and(eq(liveRounds.tournamentId, t.tournamentId), eq(liveRounds.stage, t.stage), eq(liveRounds.round, t.round)),
  matches: and(eq(liveMatches.tournamentId, t.tournamentId), eq(liveMatches.stage, t.stage), eq(liveMatches.round, t.round)),
});
const summary = (matches: Match[]) => matches.map((m) => [m.table, m.a, m.b]);

const isValidFormat = (f: LiveFormat) => Number.isInteger(f.rounds) && f.rounds >= 1 && f.rounds <= MAX_SWISS_ROUNDS;

/**
 * Starts a live event with the confirmed players who are checked in, and moves the tournament to in
 * progress. A tournament that already has results, from the results grid, cannot be run live.
 */
export async function startLiveEvent(db: Db, a: Target & LiveFormat & { seed: string }): Promise<LiveResult> {
  const { tournamentId, actorUserId, bestOf, rounds, topCut, thirdPlaceMatch, seed } = a;
  const isCheckedIn = and(eq(registrations.tournamentId, tournamentId), eq(registrations.status, "confirmed"), isNotNull(registrations.checkedInAt));
  const [[t], [existing], [result], players] = await db.batch([
    db.select({ status: tournaments.status }).from(tournaments).where(eq(tournaments.id, tournamentId)),
    db.select({ id: liveEvents.tournamentId }).from(liveEvents).where(eq(liveEvents.tournamentId, tournamentId)),
    db.select({ n: count() }).from(results).where(eq(results.tournamentId, tournamentId)),
    db.select({ userId: registrations.userId }).from(registrations).where(isCheckedIn),
  ]);
  if (!t) return fail("notFound");
  if (existing) return fail("exists");
  if (!["registration_closed", "in_progress"].includes(t.status)) return fail("stage");
  if (result!.n > 0) return fail("hasResults");
  if (!isValidFormat(a)) return fail("invalid");
  if (players.length < Math.max(MIN_PLAYERS, topCut)) return fail("tooFewPlayers");

  const format = { bestOf, rounds, topCut, thirdPlaceMatch, seed };
  try {
    await db.batch([
      db.insert(liveEvents).values({ tournamentId, ...format }),
      ...players.map((p) => db.insert(livePlayers).values({ tournamentId, userId: p.userId })),
      ...(t.status === "registration_closed"
        ? [db.update(tournaments).set({ status: "in_progress" }).where(and(eq(tournaments.id, tournamentId), eq(tournaments.status, "registration_closed")))]
        : []),
      auditEntry(db, { actorUserId, action: "live.started", entityType: "tournament", entityId: tournamentId, before: { status: t.status }, after: { ...format, players: players.map((p) => p.userId) } }),
    ]);
  } catch (e) {
    // A double click: the first one made the event.
    if (messageOf(e).includes("UNIQUE constraint failed: live_events")) return fail("exists");
    throw e;
  }
  return { ok: true };
}

/** Changes the number of rounds or the top cut while Swiss is running (players may join late or drop). */
export const setLiveFormat = (db: Db, a: Target & Omit<LiveFormat, "bestOf">) =>
  change(db, a, (s) => {
    if (s.event.stage !== "swiss") return "stage";
    if (!isValidFormat({ ...a, bestOf: s.event.bestOf }) || a.rounds < roundsOf(s, "swiss").length) return "invalid";
    const set = { rounds: a.rounds, topCut: a.topCut, thirdPlaceMatch: a.thirdPlaceMatch };
    const { rounds, topCut, thirdPlaceMatch } = s.event;
    return { action: "format", before: { rounds, topCut, thirdPlaceMatch }, after: set, set };
  });

/** Creates a round as a draft. Round 1 of the top cut closes Swiss. */
export const createLiveRound = (db: Db, a: RoundTarget) =>
  change(db, a, (s) => {
    const { stage, round } = a;
    const existing = roundsOf(s, stage);
    if (round <= existing.length) return "exists";
    if (round !== existing.length + 1) return "invalid";
    const { event } = s;
    const e = engineInput(s);
    const swiss = roundsOf(s, "swiss");
    if (!s.rounds.every((r) => isFinished(s, r))) return "unfinished";

    let matches: Match[] | null;
    if (stage === "swiss") {
      if (event.stage !== "swiss" || round > event.rounds) return "stage";
      if (activePlayers(s) < 2) return "tooFewPlayers";
      matches = pairRound({ round, players: e.players, matches: e.swiss, bestOf: e.bestOf, seed: e.seed });
    } else if (round === 1) {
      if (event.topCut === 0) return "stage";
      if (swiss.length < event.rounds) return "unfinished";
      if (activePlayers(s) < event.topCut) return "tooFewPlayers";
      matches = firstCutRound(computeStandings({ players: e.players, matches: e.swiss, bestOf: e.bestOf, seed: e.seed }), event.topCut);
    } else {
      matches = nextCutRound(e.cut, event.thirdPlaceMatch);
      if (!matches) return "stage"; // The final has been played.
    }
    return {
      action: "round.created",
      after: { stage, round, attempt: 1, matches: summary(matches) },
      set: { stage },
      statements: [db.insert(liveRounds).values({ tournamentId: a.tournamentId, stage, round }), ...insertMatches(db, a, matches)],
    };
  });

/** The latest round of its stage, if nobody has entered a result in it yet. */
function openRound(s: LiveState, a: RoundTarget): LiveRoundRow | LiveError {
  const r = roundsOf(s, a.stage).at(-1);
  if (!r || a.round > r.round) return "notFound";
  if (a.round !== r.round || s.event.stage !== a.stage) return "stage";
  return matchesOf(s, a.stage, a.round).some(isEntered) ? "hasResults" : r;
}

/** Pairs a Swiss round again, as a draft: another draw in round 1, and with today's players after that. */
export const regenerateLiveRound = (db: Db, a: Target & { round: number; attempt: number }) =>
  change(db, a, (s) => {
    const target = { ...a, stage: "swiss" as const };
    const r = openRound(s, target);
    if (typeof r === "string") return r;
    // The TO saw another draw than the current one: a double click, or someone else was first.
    if (r.attempt !== a.attempt) return "changed";
    if (activePlayers(s) < 2) return "tooFewPlayers";
    const e = engineInput(s);
    const attempt = r.attempt + 1;
    const matches = pairRound({ round: a.round, players: e.players, matches: e.swiss, bestOf: e.bestOf, seed: e.seed, attempt });
    const w = ofRound(target);
    return {
      action: "round.regenerated",
      before: { round: a.round, attempt: r.attempt, matches: summary(e.swiss.filter((m) => m.round === a.round)) },
      after: { round: a.round, attempt, matches: summary(matches) },
      // Missed rounds go too: a player who came in after the first draw is now paired.
      statements: [db.delete(liveMatches).where(w.matches), db.update(liveRounds).set({ attempt, status: "draft", endsAt: null }).where(w.round), ...insertMatches(db, target, matches)],
    };
  });

/** Removes the latest top cut round while it has no results. Removing the first one reopens Swiss. */
export const removeCutRound = (db: Db, a: Target & { round: number }) =>
  change(db, a, (s) => {
    const target = { ...a, stage: "top_cut" as const };
    const r = openRound(s, target);
    if (typeof r === "string") return r;
    return {
      action: "round.removed",
      before: { stage: "top_cut", round: a.round, matches: summary(engineInput(s).cut.filter((m) => m.round === a.round)) },
      set: a.round === 1 ? { stage: "swiss" } : {},
      statements: [db.delete(liveRounds).where(ofRound(target).round)],
    };
  });

/** Swaps two players in a Swiss round that is still a draft. One of them may have the bye. */
export const swapLivePlayers = (db: Db, a: Target & { round: number; playerX: string; playerY: string }) =>
  change(db, a, (s) => {
    const target = { ...a, stage: "swiss" as const };
    const r = openRound(s, target);
    if (typeof r === "string") return r;
    if (r.status !== "draft") return "stage";
    const paired = matchesOf(s, "swiss", a.round).filter((m) => m.result?.kind !== "missed");
    const find = (id: string) => paired.find((m) => m.playerA === id || m.playerB === id);
    const [x, y] = [find(a.playerX), find(a.playerY)];
    if (!x || !y) return "notFound";
    if (x === y) return "invalid";
    const swap = <T extends string | null>(id: T) => (id === a.playerX ? a.playerY : id === a.playerY ? a.playerX : id);
    const swapped = [x, y].map((m): Match => ({ round: a.round, table: m.tableNo, a: swap(m.playerA), b: swap(m.playerB), result: m.result }));
    return {
      action: "players.swapped",
      after: { round: a.round, players: [a.playerX, a.playerY], matches: summary(swapped) },
      // Replaced, not updated: halfway through an update a player would be in two matches.
      statements: [...[x, y].map((m) => db.delete(liveMatches).where(eq(liveMatches.id, m.id))), ...insertMatches(db, target, swapped)],
    };
  });

/** Shows a draft round to the players. */
export const publishLiveRound = (db: Db, a: RoundTarget) =>
  change(db, a, (s) => {
    const r = roundsOf(s, a.stage).find((x) => x.round === a.round);
    if (!r) return "notFound";
    if (r.status === "published") return "exists";
    return { action: "round.published", after: { stage: a.stage, round: a.round }, statements: [db.update(liveRounds).set({ status: "published" }).where(ofRound(a).round)] };
  });

/** Starts, moves or (with null) stops the timer of a published round. */
export const setRoundTimer = (db: Db, a: RoundTarget & { endsAt: Date | null }) =>
  change(db, a, (s) => {
    const r = roundsOf(s, a.stage).find((x) => x.round === a.round);
    if (!r) return "notFound";
    if (r.status !== "published") return "stage";
    return { action: "round.timer", before: { stage: a.stage, round: a.round, endsAt: r.endsAt }, after: { endsAt: a.endsAt }, statements: [db.update(liveRounds).set({ endsAt: a.endsAt }).where(ofRound(a).round)] };
  });

/**
 * Enters, corrects or (with null) clears a result. `seen` is the result the TO had on screen, so two
 * TOs cannot silently overwrite each other. Rounds already paired are not paired again.
 */
export const enterLiveResult = (db: Db, a: Target & { matchId: string; seen: MatchResult | null; result: MatchResult | null }) =>
  change(db, a, (s) => {
    const m = s.matches.find((x) => x.id === a.matchId);
    if (!m) return "notFound";
    const round = s.rounds.find((r) => r.stage === m.stage && r.round === m.round)!;
    // Swiss results are fixed once the bracket is made from them.
    if (m.stage !== s.event.stage || round.status !== "published") return "stage";
    const isLatest = m.round === roundsOf(s, m.stage).length;
    // A later round is paired from this result: in the bracket it cannot change, in Swiss it cannot go.
    if (!isLatest && (m.stage === "top_cut" || a.result === null)) return "stage";
    if (m.playerB === null) return "invalid";
    if (a.result && !isValidResult({ b: m.playerB }, a.result, s.event.bestOf)) return "invalid";
    // Someone has to advance in the top cut.
    if (a.result && m.stage === "top_cut" && !sideWins(a.result, "a") && !sideWins(a.result, "b")) return "invalid";
    if (resultKey(m.result) !== resultKey(a.seen)) return "changed";
    const match = { stage: m.stage, round: m.round, table: m.tableNo, players: [m.playerA, m.playerB] };
    return {
      action: "result.entered",
      before: { ...match, result: m.result },
      after: { result: a.result },
      statements: [db.update(liveMatches).set({ result: a.result }).where(eq(liveMatches.id, m.id))],
    };
  });

/** The Swiss rounds so far that a player is not in, to record as missed. */
const missedSoFar = (s: LiveState, userId: string) =>
  missedRounds(userId, roundsOf(s, "swiss").map((r) => r.round).filter((n) => !matchesOf(s, "swiss", n).some((m) => m.playerA === userId || m.playerB === userId)));

/**
 * Drops a player, or lets them back in during Swiss. The rounds they missed then count as losses. In
 * a round that is already paired nothing changes: the TO enters a WO, or pairs the round again.
 */
export const setLivePlayerDropped = (db: Db, a: Target & { userId: string; dropped: boolean }) =>
  change(db, a, (s) => {
    const p = s.players.find((x) => x.userId === a.userId);
    if (!p) return "notFound";
    if (p.dropped === a.dropped) return "exists";
    if (!a.dropped && s.event.stage !== "swiss") return "stage";
    const missed = a.dropped ? [] : missedSoFar(s, a.userId);
    return {
      action: a.dropped ? "player.dropped" : "player.returned",
      after: { userId: a.userId, missed: missed.map((m) => m.round) },
      statements: [
        db.update(livePlayers).set({ dropped: a.dropped }).where(and(eq(livePlayers.tournamentId, a.tournamentId), eq(livePlayers.userId, a.userId))),
        ...insertMatches(db, { tournamentId: a.tournamentId, stage: "swiss" }, missed),
      ],
    };
  });

/** Adds a late player, who needs a confirmed entry first (a walk-in gets one from "Add player"). */
export async function addLivePlayer(db: Db, a: Target & { userId: string }): Promise<LiveResult> {
  const entry = await db
    .select({ id: registrations.id })
    .from(registrations)
    .where(and(eq(registrations.tournamentId, a.tournamentId), eq(registrations.userId, a.userId), eq(registrations.status, "confirmed")))
    .get();
  if (!entry) return fail("notFound");
  return change(db, a, (s) => {
    if (s.players.some((p) => p.userId === a.userId)) return "exists";
    if (s.event.stage !== "swiss") return "stage";
    const missed = missedSoFar(s, a.userId);
    return {
      action: "player.added",
      after: { userId: a.userId, missed: missed.map((m) => m.round) },
      statements: [db.insert(livePlayers).values({ tournamentId: a.tournamentId, userId: a.userId }), ...insertMatches(db, { tournamentId: a.tournamentId, stage: "swiss" }, missed)],
    };
  });
}

/** Every planned round is played, and with a top cut the final too. */
const isOver = (s: LiveState) =>
  s.rounds.every((r) => isFinished(s, r)) && (s.event.topCut ? cutFinished(engineInput(s).cut) : roundsOf(s, "swiss").length === s.event.rounds);

const resultsOf = (db: Db, tournamentId: string) =>
  db.batch([db.select().from(tournaments).where(eq(tournaments.id, tournamentId)), db.select().from(results).where(eq(results.tournamentId, tournamentId))]);
/** Published league results are never touched from here, also when an admin publishes at this very moment. */
const notPublished = (tournamentId: string) => sql`exists (select 1 from ${tournaments} where id = ${tournamentId} and results_published_at is null)`;

/**
 * Closes a finished event and writes its league results as a draft, over any draft typed in before.
 * An admin checks and publishes it on the results screen, which is where points are calculated.
 */
export const lockLiveEvent = (db: Db, a: Target) =>
  change(db, a, async (s) => {
    if (!isOver(s)) return "unfinished";
    const [[t], before] = await resultsOf(db, a.tournamentId);
    if (!t) return "notFound";
    if (t.resultsPublishedAt) return "published";
    const rows = leagueResults({ ...engineInput(s), bonus: t.bonusPoints });
    if (checkResults(rows, new Set(s.players.map((p) => p.userId)))) return "invalid";
    return {
      action: "locked",
      after: { participants: rows.length },
      set: { stage: "locked" },
      onlyIf: notPublished(a.tournamentId),
      // The first delete also catches a draft an admin saved after it was read.
      statements: [db.delete(results).where(eq(results.tournamentId, a.tournamentId)), ...saveResultsStatements(db, { actorUserId: a.actorUserId, tournament: t, before, rows })],
    };
  });

/** Opens a locked event again to correct it, until the results are published. Its draft results go, so nobody publishes old ones. */
export const unlockLiveEvent = (db: Db, a: Target) =>
  change(db, a, async (s) => {
    const [[t], before] = await resultsOf(db, a.tournamentId);
    if (!t) return "notFound";
    if (t.resultsPublishedAt) return "published";
    return {
      action: "unlocked",
      before: { results: before },
      set: { stage: roundsOf(s, "top_cut").length ? "top_cut" : "swiss" },
      onlyIf: notPublished(a.tournamentId),
      statements: [db.delete(results).where(eq(results.tournamentId, a.tournamentId))],
    };
  }, true);
