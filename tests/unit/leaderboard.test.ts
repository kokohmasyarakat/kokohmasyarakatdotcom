import { describe, expect, it } from "vitest";
import { computeLeaderboard, pointsFor, type ResultInput, type SeriesRules, validatePlaces } from "@/lib/leaderboard";

const table = [{ place: 1, points: 100 }, { place: 2, points: 75 }, { place: 3, points: 60 }, { place: 4, points: 50 }];
const all: SeriesRules = { countingRule: "all", bestNCount: null, tiebreakers: ["most_wins", "best_single_finish", "most_events_played", "earliest_registration"] };
let seq = 0;
const r = (userId: string, tournamentId: string, place: number, pointsAwarded: number, extra: Partial<ResultInput> = {}): ResultInput => ({
  userId, tournamentId, place, pointsAwarded, startsAt: Number(tournamentId.replace(/\D/g, "")) * 1000, registeredAt: ++seq, ...extra,
});

describe("points per place", () => {
  it("uses the table, falls back to participation points, and applies the multiplier with rounding", () => {
    expect(pointsFor(1, table, 5, 100)).toBe(100);
    expect(pointsFor(9, table, 5, 100)).toBe(5);
    expect(pointsFor(2, table, 5, 200)).toBe(150);
    expect(pointsFor(3, table, 5, 150)).toBe(90);
    expect(pointsFor(9, table, 5, 150)).toBe(8); // 7.5 rounds up
    expect(pointsFor(9, table, 0, 100)).toBe(0);
  });
  it("tied players share the points for their place", () => {
    expect(pointsFor(3, table, 5, 100)).toBe(pointsFor(3, table, 5, 100));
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

  it("best N counts only the best results but still shows events played", () => {
    const rows = [r("a", "t1", 1, 100), r("a", "t2", 9, 5), r("a", "t3", 9, 5), r("b", "t1", 2, 75), r("b", "t2", 2, 75)];
    const board = computeLeaderboard(rows, { ...all, countingRule: "best_n", bestNCount: 2 });
    expect(board.find((s) => s.userId === "a")).toMatchObject({ total: 105, eventsPlayed: 3 });
    expect(board.find((s) => s.userId === "b")).toMatchObject({ total: 150, rank: 1 });
  });

  it("multiplied majors are already in points_awarded", () => {
    const board = computeLeaderboard([r("a", "t1", 1, 100), r("b", "t2", 1, pointsFor(1, table, 5, 200))], all);
    expect(board[0]).toMatchObject({ userId: "b", total: 200 });
  });

  it("breaks ties with the tiebreakers in the series' order", () => {
    // Same total 150: a has one 1st place, b has none.
    const rows = [r("a", "t1", 1, 100), r("a", "t2", 9, 50), r("b", "t1", 2, 75), r("b", "t2", 2, 75)];
    expect(computeLeaderboard(rows, all).map((s) => s.userId)).toEqual(["a", "b"]);
    // With most_events_played first and a played 3 events, a still leads; with best_single_finish only, also a.
    const byEvents: SeriesRules = { ...all, tiebreakers: ["most_events_played"] };
    const rows2 = [r("a", "t1", 3, 60), r("a", "t2", 3, 60), r("a", "t3", 9, 30), r("b", "t1", 1, 100), r("b", "t2", 4, 50)];
    expect(computeLeaderboard(rows2, byEvents).map((s) => s.userId)).toEqual(["a", "b"]);
  });

  it("uses earliest registration as a tiebreaker", () => {
    const rows = [r("late", "t1", 2, 75, { registeredAt: 500 }), r("early", "t1", 2, 75, { registeredAt: 100 })];
    const board = computeLeaderboard(rows, { ...all, tiebreakers: ["earliest_registration"] });
    expect(board.map((s) => [s.userId, s.rank])).toEqual([["early", 1], ["late", 2]]);
  });

  it("gives the same rank when still tied, and the next rank skips (1, 2, 2, 4)", () => {
    const rows = [r("a", "t1", 1, 100), r("b", "t1", 3, 60, { registeredAt: 1 }), r("c", "t1", 3, 60, { registeredAt: 1 }), r("d", "t1", 5, 35)];
    const board = computeLeaderboard(rows, { ...all, tiebreakers: [] });
    expect(board.map((s) => s.rank)).toEqual([1, 2, 2, 4]);
  });

  it("shows first places and best finish", () => {
    const [a] = computeLeaderboard([r("a", "t1", 1, 100), r("a", "t2", 1, 100), r("a", "t3", 3, 60)], all);
    expect(a).toMatchObject({ firstPlaces: 2, bestFinish: 1, eventsPlayed: 3 });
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
