import { describe, expect, it } from "vitest";
import { DEFAULT_BONUS_POINTS, type Tiebreaker } from "@/db/schema";
import { bonusFor, computeLeaderboard, pointsFor, type ResultInput, type SeriesRules, validatePlaces } from "@/lib/leaderboard";

const bonus = DEFAULT_BONUS_POINTS; // 150 / 80 / 40 / 15 / 0
const all: SeriesRules = { countingRule: "all", bestNCount: null, tiebreakers: ["most_wins", "best_single_finish"] };
const r = (userId: string, tournamentId: string, place: number, pointsAwarded: number, extra: Partial<ResultInput> = {}): ResultInput => ({
  userId, tournamentId, place, pointsAwarded, startsAt: Number(tournamentId.replace(/\D/g, "")) * 1000, ...extra,
});

describe("tournament score", () => {
  it("matches the sheet's example: 2nd of 29, 4 wins, 1 loss, no WO", () => {
    expect(pointsFor({ place: 2, wins: 4, losses: 1, noShowLosses: 0 }, bonus, 29)).toBe((4 * 5 + 1 * 2 + 0 + 80) * 29);
  });
  it("scores 5 per win, 2 per loss, 1 per no-show loss, before the bonus", () => {
    expect(pointsFor({ place: 20, wins: 1, losses: 1, noShowLosses: 1 }, bonus, 1)).toBe(8);
    expect(pointsFor({ place: 20, wins: null, losses: null, noShowLosses: null }, bonus, 10)).toBe(0);
  });
  it("gives the bonus by placement band", () => {
    expect([1, 2, 3, 4, 5, 8, 9, 16, 17].map((p) => bonusFor(p, bonus))).toEqual([150, 80, 40, 40, 15, 15, 0, 0, 0]);
    const custom = { champion: 200, runnerUp: 100, top4: 50, top8: 20, top16: 5 };
    expect([1, 2, 4, 6, 12, 17].map((p) => bonusFor(p, custom))).toEqual([200, 100, 50, 20, 5, 0]);
  });
  it("multiplies the whole score by the number of participants", () => {
    const rec = { place: 1, wins: 5, losses: 0, noShowLosses: 0 };
    expect(pointsFor(rec, bonus, 8)).toBe(175 * 8);
    expect(pointsFor(rec, bonus, 16)).toBe(175 * 16);
  });
  it("tied players get the same bonus", () => {
    expect(bonusFor(3, bonus)).toBe(bonusFor(3, bonus));
  });
});

describe("place validation", () => {
  it("accepts 1..n and ties that skip the following places", () => {
    expect(validatePlaces([1, 2, 3, 4])).toBeNull();
    expect(validatePlaces([3, 1, 2, 3, 5])).toBeNull();
    expect(validatePlaces([1, 1, 3])).toBeNull();
  });
  it("rejects gaps, missing 1st, ties that do not skip, and fractions", () => {
    expect(validatePlaces([1, 3])).toEqual({ expected: 2, got: 3 });
    expect(validatePlaces([2, 3])).toEqual({ expected: 1, got: 2 });
    expect(validatePlaces([1, 2, 2, 3])).toEqual({ expected: 4, got: 3 });
    expect(validatePlaces([1, 1.5])).not.toBeNull();
  });
});

describe("leaderboard", () => {
  it("sums points across tournaments and orders by total", () => {
    const board = computeLeaderboard([r("a", "t1", 1, 100), r("b", "t1", 2, 75), r("b", "t2", 1, 100), r("a", "t2", 4, 50)], all);
    expect(board.map((s) => [s.userId, s.rank, s.total, s.eventsPlayed])).toEqual([["b", 1, 175, 2], ["a", 2, 150, 2]]);
  });

  it("counts only the best X results but still shows events played", () => {
    const rows = [r("a", "t1", 1, 100), r("a", "t2", 9, 5), r("a", "t3", 9, 5), r("b", "t1", 2, 75), r("b", "t2", 2, 75)];
    const board = computeLeaderboard(rows, { ...all, countingRule: "best_n", bestNCount: 2 });
    expect(board.find((s) => s.userId === "a")).toMatchObject({ total: 105, eventsPlayed: 3 });
    expect(board.find((s) => s.userId === "b")).toMatchObject({ total: 150, rank: 1 });
  });

  it("bigger tournaments are already worth more in points_awarded", () => {
    const win = { place: 1, wins: 5, losses: 0, noShowLosses: 0 };
    const board = computeLeaderboard([r("a", "t1", 1, pointsFor(win, bonus, 8)), r("b", "t2", 1, pointsFor(win, bonus, 30))], all);
    expect(board[0]).toMatchObject({ userId: "b", total: 175 * 30 });
  });

  it("breaks ties with the tiebreakers in the series' order", () => {
    // Same total 150: a has one 1st place, b has none.
    const rows = [r("a", "t1", 1, 100), r("a", "t2", 9, 50), r("b", "t1", 2, 75), r("b", "t2", 2, 75)];
    expect(computeLeaderboard(rows, all).map((s) => s.userId)).toEqual(["a", "b"]);
    // Same total 120, no 1st places: best single finish decides (c's 2nd beats d's 3rd).
    const rows2 = [r("c", "t1", 2, 60), r("c", "t2", 9, 60), r("d", "t1", 3, 60), r("d", "t2", 3, 60)];
    expect(computeLeaderboard(rows2, { ...all, tiebreakers: ["best_single_finish"] }).map((s) => s.userId)).toEqual(["c", "d"]);
  });

  it("ignores retired tiebreakers an older series may still store", () => {
    const rows = [r("a", "t1", 3, 60), r("a", "t2", 3, 60), r("b", "t1", 2, 120)];
    const old = { ...all, tiebreakers: ["most_events_played", "best_single_finish"] as unknown as Tiebreaker[] };
    expect(computeLeaderboard(rows, old).map((s) => s.userId)).toEqual(["b", "a"]);
  });

  it("gives the same rank when still tied, and the next rank skips (1, 2, 2, 4)", () => {
    const rows = [r("a", "t1", 1, 100), r("b", "t1", 3, 60), r("c", "t1", 3, 60), r("d", "t1", 5, 35)];
    const board = computeLeaderboard(rows, { ...all, tiebreakers: [] });
    expect(board.map((s) => s.rank)).toEqual([1, 2, 2, 4]);
  });

  it("shows first places and best finish", () => {
    const [a] = computeLeaderboard([r("a", "t1", 1, 100), r("a", "t2", 1, 100), r("a", "t3", 3, 60)], all);
    expect(a).toMatchObject({ firstPlaces: 2, bestFinish: "champion", eventsPlayed: 3 });
  });

  it("rank change compares with the board before the most recent tournament", () => {
    const rows = [r("a", "t1", 1, 100), r("b", "t1", 2, 75), r("b", "t2", 1, 100), r("a", "t2", 4, 50), r("c", "t2", 2, 75)];
    const board = computeLeaderboard(rows, all);
    expect(board.find((s) => s.userId === "b")?.rankChange).toBe(1);
    expect(board.find((s) => s.userId === "a")?.rankChange).toBe(-1);
    expect(board.find((s) => s.userId === "c")?.rankChange).toBeNull();
  });

  it("is empty with no results, and players with zero events never appear", () => {
    expect(computeLeaderboard([], all)).toEqual([]);
    expect(computeLeaderboard([r("a", "t1", 1, 100)], all).map((s) => s.userId)).toEqual(["a"]);
  });

  it("a player who scored 0 points still appears with their event", () => {
    const board = computeLeaderboard([r("a", "t1", 1, 100), r("z", "t1", 30, 0)], all);
    expect(board.find((s) => s.userId === "z")).toMatchObject({ total: 0, eventsPlayed: 1, rank: 2 });
  });
});
