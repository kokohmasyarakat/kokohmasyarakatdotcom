import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, type Db } from "@/db";
import { DEFAULT_BONUS_POINTS } from "@/db/schema";
import { personalData } from "@/lib/data-export";
import {
  addLivePlayer, createLiveRound, engineInput, enterLiveResult, loadLiveEvent, publishLiveRound, regenerateLiveRound, removeCutRound,
  setLiveFormat, setLivePlayerDropped, setRoundTimer, startLiveEvent, swapLivePlayers, type LiveFormat, type LiveState,
} from "@/lib/live-events";
import { leagueResults } from "@/lib/tournament/league-result";
import type { MatchResult } from "@/lib/tournament/swiss";
import { freshD1 } from "./d1";

vi.mock("server-only", () => ({}));

let d1: D1Database;
let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ d1, close } = await freshD1(40));
  db = createDb(d1);
}, 60_000);
afterAll(async () => close?.());

const ok = { ok: true };
const err = (error: string) => ({ ok: false, error });
const n = async (query: string, ...args: unknown[]) => (await d1.prepare(query).bind(...args).first<{ n: number }>())!.n;
const live = async (id: string): Promise<LiveState> => (await loadLiveEvent(db, id))!;
const at = (id: string) => ({ tournamentId: id, actorUserId: "u39" });
const swiss = (id: string, round: number) => ({ ...at(id), stage: "swiss" as const, round });
const cut = (id: string, round: number) => ({ ...at(id), stage: "top_cut" as const, round });
const aWins: MatchResult = { kind: "win", winner: "a", games: [2, 0] };
const bWins: MatchResult = { kind: "win", winner: "b", games: [1, 2] };

/** A tournament with closed registration: `players` checked in, plus u30 confirmed but not checked in. */
async function tournament(id: string, players: number, status = "registration_closed") {
  await d1.prepare(`INSERT INTO tournaments (id, name, slug, starts_at, status, points_multiplier, is_online, waitlist_enabled, requires_approval, created_at, updated_at)
                    VALUES (?1, ?1, ?1, 0, ?2, 100, 0, 1, 0, 0, 0)`).bind(id, status).run();
  const entry = (u: string, checkedIn: number | null) =>
    d1.prepare("INSERT INTO registrations (id, tournament_id, user_id, status, payment_status, checked_in_at, created_at, updated_at) VALUES (?1, ?2, ?3, 'confirmed', 'not_required', ?4, 0, 0)").bind(crypto.randomUUID(), id, u, checkedIn);
  await d1.batch([...Array.from({ length: players }, (_, i) => entry(`u${i}`, 1)), entry("u30", null)]);
}
async function start(id: string, players: number, format: Partial<LiveFormat> = {}) {
  await tournament(id, players);
  expect(await startLiveEvent(db, { ...at(id), bestOf: 3, rounds: 3, topCut: 0, thirdPlaceMatch: false, seed: "s", ...format })).toEqual(ok);
}
const enter = (id: string, matchId: string, result: MatchResult | null, seen: MatchResult | null = null) => enterLiveResult(db, { ...at(id), matchId, seen, result });
const openMatches = (s: LiveState) => s.matches.filter((m) => m.result === null);
/** Publishes a round and lets side A win every match. */
async function playRound(id: string, t: ReturnType<typeof swiss> | ReturnType<typeof cut>) {
  expect(await createLiveRound(db, t)).toEqual(ok);
  expect(await publishLiveRound(db, t)).toEqual(ok);
  for (const m of openMatches(await live(id))) expect(await enter(id, m.id, aWins)).toEqual(ok);
}

describe("starting", () => {
  it("takes only checked-in players, moves the tournament on, and starts once", async () => {
    await tournament("start", 6);
    const go = () => startLiveEvent(db, { ...at("start"), bestOf: 3, rounds: 3, topCut: 4, thirdPlaceMatch: false, seed: "s" });
    const outcomes = await Promise.all([go(), go(), go()]);
    expect(outcomes.filter((o) => o.ok)).toHaveLength(1);
    expect(outcomes.filter((o) => !o.ok)).toEqual([err("exists"), err("exists")]);
    const s = await live("start");
    expect(s.players.map((p) => p.userId).sort()).toEqual(["u0", "u1", "u2", "u3", "u4", "u5"]);
    expect(await n("SELECT COUNT(*) n FROM tournaments WHERE id = 'start' AND status = 'in_progress'")).toBe(1);
    expect(await n("SELECT COUNT(*) n FROM audit_log WHERE entity_id = 'start' AND action = 'live.started'")).toBe(1);
  });
  it("refuses a wrong status, too few players, bad rounds, and a tournament that has results", async () => {
    const go = (id: string, f: Partial<LiveFormat> = {}) => startLiveEvent(db, { ...at(id), bestOf: 1, rounds: 3, topCut: 0, thirdPlaceMatch: false, seed: "s", ...f });
    expect(await go("nope")).toEqual(err("notFound"));
    await tournament("open", 6, "registration_open");
    expect(await go("open")).toEqual(err("stage"));
    await tournament("few", 3);
    expect(await go("few")).toEqual(err("tooFewPlayers"));
    await tournament("six", 6);
    expect(await go("six", { topCut: 8 })).toEqual(err("tooFewPlayers"));
    expect(await go("six", { rounds: 11 })).toEqual(err("invalid"));
    await d1.prepare("INSERT INTO results (id, tournament_id, user_id, place, created_at, updated_at) VALUES ('r', 'six', 'u0', 1, 0, 0)").run();
    expect(await go("six")).toEqual(err("hasResults"));
    expect(await loadLiveEvent(db, "six")).toBeNull();
  });
});

describe("two people at once", () => {
  it("creates a round once, however often it is asked for", async () => {
    await start("race", 8);
    const outcomes = await Promise.all(Array.from({ length: 20 }, () => createLiveRound(db, swiss("race", 1))));
    expect(outcomes.filter((o) => o.ok)).toHaveLength(1);
    expect(outcomes.filter((o) => !o.ok)).toEqual(Array(19).fill(err("exists")));
    const s = await live("race");
    expect([s.rounds.length, s.matches.length, s.event.version]).toEqual([1, 4, 1]);
    expect(await n("SELECT COUNT(*) n FROM audit_log WHERE entity_id = 'race' AND action = 'live.round.created'")).toBe(1);
  });
  it("keeps results that are entered for different tables at the same moment", async () => {
    await publishLiveRound(db, swiss("race", 1));
    const matches = openMatches(await live("race"));
    expect(await Promise.all(matches.map((m) => enter("race", m.id, aWins)))).toEqual([ok, ok, ok, ok]);
    expect(openMatches(await live("race"))).toHaveLength(0);
  });
  it("lets only one of two different results for one table through", async () => {
    await createLiveRound(db, swiss("race", 2));
    await publishLiveRound(db, swiss("race", 2));
    const m = openMatches(await live("race"))[0]!;
    const outcomes = await Promise.all([enter("race", m.id, aWins), enter("race", m.id, bWins)]);
    expect(outcomes.filter((o) => o.ok)).toHaveLength(1);
    expect(outcomes.filter((o) => !o.ok)).toEqual([err("changed")]);
  });
});

describe("a correction while the next round is made", () => {
  it("never leaves a round that was paired from the old result without saying so", async () => {
    await start("late-fix", 8);
    await playRound("late-fix", swiss("late-fix", 1));
    const m = (await live("late-fix")).matches[0]!;
    // Clearing a result and pairing from it exclude each other: exactly one of them happens.
    const [cleared, created] = await Promise.all([enter("late-fix", m.id, null, aWins), createLiveRound(db, swiss("late-fix", 2))]);
    expect([cleared, created]).toContainEqual(ok);
    expect(cleared.ok ? created : cleared).toEqual(err(cleared.ok ? "unfinished" : "stage"));
    const s = await live("late-fix");
    expect(s.rounds).toHaveLength(cleared.ok ? 1 : 2);
    expect(s.matches.find((x) => x.id === m.id)!.result).toEqual(cleared.ok ? null : aWins);
  });
});

describe("rounds and results", () => {
  it("draws again on request, once per draw, and never after a result", async () => {
    await start("redraw", 8);
    await createLiveRound(db, swiss("redraw", 1));
    const first = (await live("redraw")).matches.map((m) => [m.playerA, m.playerB]);
    const again = () => regenerateLiveRound(db, { ...at("redraw"), round: 1, attempt: 1 });
    expect((await Promise.all([again(), again()])).filter((o) => o.ok)).toHaveLength(1);
    const s = await live("redraw");
    expect(s.rounds[0]).toMatchObject({ attempt: 2, status: "draft" });
    expect(s.matches.map((m) => [m.playerA, m.playerB])).not.toEqual(first);
    await publishLiveRound(db, swiss("redraw", 1));
    expect(await enter("redraw", s.matches[0]!.id, aWins)).toEqual(ok);
    expect(await regenerateLiveRound(db, { ...at("redraw"), round: 1, attempt: 2 })).toEqual(err("hasResults"));
  });
  it("swaps two players while the round is a draft, the bye included", async () => {
    await start("swap", 7);
    await createLiveRound(db, swiss("swap", 1));
    const before = await live("swap");
    const bye = before.matches.find((m) => m.playerB === null)!;
    const table = before.matches.find((m) => m.tableNo === 1)!;
    const swap = (playerX: string, playerY: string) => swapLivePlayers(db, { ...at("swap"), round: 1, playerX, playerY });
    expect(await swap(table.playerA, table.playerB!)).toEqual(err("invalid"));
    expect(await swap(table.playerB!, bye.playerA)).toEqual(ok);
    const after = await live("swap");
    expect(after.matches.find((m) => m.playerB === null)).toMatchObject({ playerA: table.playerB, result: { kind: "bye" } });
    expect(after.matches.find((m) => m.tableNo === 1)).toMatchObject({ playerA: table.playerA, playerB: bye.playerA, result: null });
    expect(new Set(after.matches.flatMap((m) => [m.playerA, m.playerB]).filter(Boolean)).size).toBe(7);
    await publishLiveRound(db, swiss("swap", 1));
    expect(await swap("u0", "u1")).toEqual(err("stage"));
  });
  it("checks results, keeps drafts closed, and waits for every result", async () => {
    await start("rules", 4);
    await createLiveRound(db, swiss("rules", 1));
    const [m, other] = (await live("rules")).matches;
    expect(await enter("rules", m!.id, aWins)).toEqual(err("stage")); // Still a draft.
    expect(await setRoundTimer(db, { ...swiss("rules", 1), endsAt: new Date(5) })).toEqual(err("stage"));
    await publishLiveRound(db, swiss("rules", 1));
    expect(await publishLiveRound(db, swiss("rules", 1))).toEqual(err("exists"));
    expect(await setRoundTimer(db, { ...swiss("rules", 1), endsAt: new Date(5) })).toEqual(ok);
    expect((await live("rules")).rounds[0]!.endsAt).toEqual(new Date(5));
    expect(await enter("rules", m!.id, { kind: "win", winner: "a", games: [1, 1] })).toEqual(err("invalid"));
    expect(await enter("rules", "nope", aWins)).toEqual(err("notFound"));
    expect(await enter("rules", m!.id, aWins)).toEqual(ok);
    expect(await createLiveRound(db, swiss("rules", 2))).toEqual(err("unfinished"));
    expect(await createLiveRound(db, swiss("rules", 3))).toEqual(err("invalid"));
    // A correction needs the result that was on screen; clearing works while the round is the last one.
    expect(await enter("rules", m!.id, bWins)).toEqual(err("changed"));
    expect(await enter("rules", m!.id, null, aWins)).toEqual(ok);
    expect(await enter("rules", m!.id, aWins)).toEqual(ok);
    expect(await enter("rules", other!.id, { kind: "double_loss" })).toEqual(ok);
    expect(await createLiveRound(db, swiss("rules", 2))).toEqual(ok);
    const paired = (await live("rules")).matches.filter((x) => x.round === 2).map((x) => x.id);
    expect(await enter("rules", m!.id, bWins, aWins)).toEqual(ok); // Round 1 corrected; round 2 stays as paired.
    expect(await enter("rules", m!.id, null, bWins)).toEqual(err("stage"));
    expect((await live("rules")).matches.filter((x) => x.round === 2).map((x) => x.id)).toEqual(paired);
  });
  it("changes the number of rounds, but not below the rounds that exist", async () => {
    const f = { ...at("rules"), topCut: 0 as const, thirdPlaceMatch: false };
    expect(await setLiveFormat(db, { ...f, rounds: 1 })).toEqual(err("invalid"));
    expect(await setLiveFormat(db, { ...f, rounds: 2 })).toEqual(ok);
    await publishLiveRound(db, swiss("rules", 2));
    for (const m of openMatches(await live("rules"))) await enter("rules", m.id, aWins);
    expect(await createLiveRound(db, swiss("rules", 3))).toEqual(err("stage"));
    expect(await createLiveRound(db, cut("rules", 1))).toEqual(err("stage")); // No top cut in this event.
  });
  it("changes nothing once the event is locked", async () => {
    await d1.prepare("UPDATE live_events SET stage = 'locked' WHERE tournament_id = 'rules'").run();
    expect(await setLivePlayerDropped(db, { ...at("rules"), userId: "u0", dropped: true })).toEqual(err("stage"));
  });
});

describe("players who come and go", () => {
  it("records missed rounds for a late player and for one who returns", async () => {
    await start("late", 6);
    await playRound("late", swiss("late", 1));
    const player = (userId: string) => ({ ...at("late"), userId });
    expect(await addLivePlayer(db, player("u20"))).toEqual(err("notFound")); // No entry in this tournament.
    expect(await addLivePlayer(db, player("u30"))).toEqual(ok);
    expect(await addLivePlayer(db, player("u30"))).toEqual(err("exists"));
    expect(await setLivePlayerDropped(db, { ...player("u0"), dropped: true })).toEqual(ok);
    await playRound("late", swiss("late", 2));
    const rowsOf = async (u: string) => (await live("late")).matches.filter((m) => m.playerA === u || m.playerB === u).map((m) => [m.round, m.result?.kind]);
    expect((await rowsOf("u30"))[0]).toEqual([1, "missed"]);
    expect(await rowsOf("u0")).toHaveLength(1);
    expect(await setLivePlayerDropped(db, { ...player("u0"), dropped: false })).toEqual(ok);
    expect((await rowsOf("u0"))[1]).toEqual([2, "missed"]);
  });
  it("pairs a player who arrives during a draft when the round is drawn again", async () => {
    await start("draft", 5);
    await createLiveRound(db, swiss("draft", 1));
    await addLivePlayer(db, { ...at("draft"), userId: "u30" });
    expect((await live("draft")).matches.find((m) => m.playerA === "u30")).toMatchObject({ result: { kind: "missed" } });
    expect(await regenerateLiveRound(db, { ...at("draft"), round: 1, attempt: 1 })).toEqual(ok);
    const s = await live("draft");
    expect(s.matches).toHaveLength(3);
    expect(s.matches.every((m) => m.playerB !== null)).toBe(true);
  });
});

describe("a whole event", () => {
  it("runs Swiss and a Top 4, ends in league rows, and never writes to results or the leaderboard", async () => {
    await start("full", 9, { rounds: 4, topCut: 4 });
    const before = await d1.prepare("SELECT updated_at u FROM tournaments WHERE id = 'full'").first();
    const resultsBefore = await n("SELECT COUNT(*) n FROM results");
    expect(await createLiveRound(db, cut("full", 1))).toEqual(err("unfinished"));
    for (let r = 1; r <= 4; r++) await playRound("full", swiss("full", r));
    // The bracket can be taken back while it has no results, which reopens Swiss.
    expect(await createLiveRound(db, cut("full", 1))).toEqual(ok);
    const swissMatch = (await live("full")).matches.find((m) => m.stage === "swiss" && m.playerB)!;
    expect(await enter("full", swissMatch.id, bWins, aWins)).toEqual(err("stage"));
    expect(await removeCutRound(db, { ...at("full"), round: 1 })).toEqual(ok);
    let s = await live("full");
    expect([s.event.stage, s.matches.filter((m) => m.stage === "top_cut").length]).toEqual(["swiss", 0]);

    expect(await createLiveRound(db, cut("full", 1))).toEqual(ok);
    await publishLiveRound(db, cut("full", 1));
    const [semi, semi2] = openMatches(await live("full"));
    expect(await enter("full", semi!.id, { kind: "double_loss" })).toEqual(err("invalid"));
    await enter("full", semi!.id, aWins);
    expect(await removeCutRound(db, { ...at("full"), round: 1 })).toEqual(err("hasResults"));
    await enter("full", semi2!.id, { kind: "wo", winner: "b" });
    await playRound("full", cut("full", 2));
    expect(await enter("full", semi!.id, bWins, aWins)).toEqual(err("stage")); // The final was made from it.
    expect(await createLiveRound(db, cut("full", 3))).toEqual(err("stage"));

    s = await live("full");
    const rows = leagueResults({ ...engineInput(s), bonus: DEFAULT_BONUS_POINTS });
    expect(rows).toHaveLength(9);
    expect(rows.slice(0, 5).map((r) => r.placement)).toEqual(["champion", "runnerUp", "top4", "top4", "none"]);
    expect(rows.reduce((t, r) => t + r.wins!, 0)).toBe(4 * 5);
    expect(await d1.prepare("SELECT updated_at u FROM tournaments WHERE id = 'full'").first()).toEqual(before);
    expect(await n("SELECT COUNT(*) n FROM results")).toBe(resultsBefore);
  });
  it("exports a player's published matches, without the other player's name", async () => {
    await start("export", 4);
    await createLiveRound(db, swiss("export", 1));
    const mine = async () => (await personalData(d1, "u0"))!.liveMatches.filter((m) => m.tournament === "export");
    expect(await mine()).toEqual([]);
    await publishLiveRound(db, swiss("export", 1));
    const [m, ...rest] = await mine();
    expect(rest).toEqual([]);
    expect(Object.keys(m!).sort()).toEqual(["result", "round", "side", "stage", "table", "tournament"]);
  });
  it("goes when the tournament is deleted", async () => {
    await d1.prepare("INSERT INTO live_staff (tournament_id, user_id, created_at) VALUES ('full', 'u1', 0)").run();
    await d1.batch([d1.prepare("DELETE FROM registrations WHERE tournament_id = 'full'"), d1.prepare("DELETE FROM tournaments WHERE id = 'full'")]);
    for (const t of ["live_events", "live_players", "live_rounds", "live_matches", "live_staff"]) expect(await n(`SELECT COUNT(*) n FROM ${t} WHERE tournament_id = 'full'`)).toBe(0);
  });
});
