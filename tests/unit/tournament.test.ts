import { describe, expect, it } from "vitest";
import { DEFAULT_BONUS_POINTS, PLACEMENTS } from "@/db/schema";
import { checkResults } from "@/lib/domain/results-input";
import { placeOfPlacement, pointsFor } from "@/lib/leaderboard";
import { leagueResults } from "@/lib/tournament/league-result";
import { computeStandings, isValidResult, missedRounds, pairRound, suggestedRounds, type BestOf, type Match, type MatchResult, type Player } from "@/lib/tournament/swiss";
import { finalOrder, firstCutRound, nextCutRound, type TopCut } from "@/lib/tournament/top-cut";

const ids = (n: number) => Array.from({ length: n }, (_, i) => `p${String(i + 1).padStart(3, "0")}`);
const roster = (n: number): Player[] => ids(n).map((id) => ({ id }));
const win = (winner: "a" | "b", games: [number, number] = winner === "a" ? [2, 0] : [0, 2]): MatchResult => ({ kind: "win", winner, games });
const match = (round: number, a: string, b: string | null, result: MatchResult | null): Match => ({ round, table: b ? 1 : null, a, b, result });
/** The lower player number always wins. */
const strongerWins = (m: Match): Match => (m.result ? m : { ...m, result: win(m.a < m.b! ? "a" : "b") });
/** A repeatable coin toss per match. */
const coin = (salt: number) => (m: Match): Match =>
  m.result ? m : { ...m, result: win([...`${m.round}${m.a}${m.b}${salt}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7) % 7 < 4 ? "a" : "b") };
const pairs = (ms: Match[]) => ms.filter((m) => m.b !== null).map((m) => [m.a, m.b].sort().join("-"));

function playSwiss(players: Player[], rounds: number, play: (m: Match) => Match, seed = "s", bestOf: BestOf = 3) {
  const matches: Match[] = [];
  for (let round = 1; round <= rounds; round++) matches.push(...pairRound({ round, players, matches, bestOf, seed }).map(play));
  return matches;
}
function playCut(standings: ReturnType<typeof computeStandings>, size: Exclude<TopCut, 0>, play: (m: Match) => Match, third = false) {
  const cut: Match[] = firstCutRound(standings, size).map(play);
  for (let next = nextCutRound(cut, third); next; next = nextCutRound(cut, third)) cut.push(...next.map(play));
  return cut;
}

describe("match results", () => {
  const m = { b: "y" };
  it("refuses draws and impossible scores", () => {
    for (const games of [[1, 1], [0, 0], [3, 0], [0, 2], [2, -1], [1.5, 0]] as [number, number][]) expect(isValidResult(m, win("a", games), 3)).toBe(false);
    for (const games of [[2, 0], [2, 1], [1, 0]] as [number, number][]) expect(isValidResult(m, win("a", games), 3)).toBe(true);
    expect(isValidResult(m, win("a", [1, 0]), 1)).toBe(true);
    expect(isValidResult(m, win("a", [2, 0]), 1)).toBe(false);
  });
  it("keeps byes and missed rounds for matches without an opponent", () => {
    expect(isValidResult({ b: null }, { kind: "bye" }, 3)).toBe(true);
    expect(isValidResult({ b: null }, win("a"), 3)).toBe(false);
    expect(isValidResult(m, { kind: "bye" }, 3)).toBe(false);
  });
});

describe("standings", () => {
  it("matches a hand-worked example, with the 33% floor", () => {
    // A 2-0 B, C 2-0 D, A 2-1 C, B 2-0 D. MW: A 1, B 0.5, C 0.5, D 0.33. GW: A 4/5, B 2/4, C 3/5, D 0.33.
    const matches = [match(1, "A", "B", win("a")), match(1, "C", "D", win("a")), match(2, "A", "C", win("a", [2, 1])), match(2, "B", "D", win("a"))];
    const rows = computeStandings({ players: ["A", "B", "C", "D"].map((id) => ({ id })), matches, bestOf: 3, seed: "s" });
    // B and C are level on points and OMW% (0.665); GW% puts C first.
    expect(rows.map((r) => [r.playerId, r.points, r.omw, r.gw, r.ogw])).toEqual([
      ["A", 6, 0.5, 0.8, 0.55],
      ["C", 3, 0.665, 0.6, 0.565],
      ["B", 3, 0.665, 0.5, 0.565],
      ["D", 0, 0.5, 0.33, 0.55],
    ]);
    // The order of the tiebreakers is one list.
    const by = computeStandings({ players: ["A", "B", "C", "D"].map((id) => ({ id })), matches, bestOf: 3, seed: "s", tiebreakers: ["omw", "gw"] });
    expect(by.map((r) => r.playerId)).toEqual(["C", "B", "A", "D"]);
  });
  it("counts a bye as a full win but not as an opponent", () => {
    const [a] = computeStandings({ players: [{ id: "A" }, { id: "B" }], matches: [match(1, "A", null, { kind: "bye" }), match(2, "A", "B", win("b"))], bestOf: 3, seed: "s" }).filter((r) => r.playerId === "A");
    expect(a).toMatchObject({ points: 3, wins: 1, losses: 1, byes: 1, gw: 0.5, omw: 1 });
  });
  it("gives 0 points to both players for a double loss, and the WO win in full", () => {
    const rows = computeStandings({
      players: roster(4), bestOf: 3, seed: "s",
      matches: [match(1, "p001", "p002", { kind: "double_loss" }), match(1, "p003", "p004", { kind: "wo", winner: "b" })],
    });
    expect(Object.fromEntries(rows.map((r) => [r.playerId, [r.points, r.losses, r.gw]]))).toEqual({ p001: [0, 1, 0.33], p002: [0, 1, 0.33], p003: [0, 1, 0.33], p004: [3, 0, 1] });
  });
  it("breaks a complete tie by a draw that only the seed changes", () => {
    const order = (seed: string, players = roster(12)) => computeStandings({ players, matches: [], bestOf: 1, seed }).map((r) => r.playerId);
    expect(order("s", roster(12).reverse())).toEqual(order("s"));
    expect(order("other")).not.toEqual(order("s"));
  });
});

describe("Swiss pairing", () => {
  it("suggests rounds for the size of the field", () => {
    expect([3, 4, 8, 9, 16, 17, 32, 33, 64, 65, 128, 129].map(suggestedRounds)).toEqual([null, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8]);
  });
  it("repeats the same pairings from the same seed, and draws again for another seed or attempt", () => {
    const first = (seed: string, attempt?: number, players = roster(16)) => pairRound({ round: 1, players, matches: [], bestOf: 1, seed, attempt });
    expect(first("s", 1, roster(16).reverse())).toEqual(first("s"));
    expect(first("s", 2)).not.toEqual(first("s"));
    expect(first("t")).not.toEqual(first("s"));
    expect(playSwiss(roster(30), 5, coin(1))).toEqual(playSwiss(roster(30), 5, coin(1)));
  });
  it("pairs later rounds from the top of the standings down", () => {
    const matches = playSwiss(roster(8), 1, strongerWins);
    const order = computeStandings({ players: roster(8), matches, bestOf: 3, seed: "s" }).map((r) => r.playerId);
    expect(pairRound({ round: 2, players: roster(8), matches, bestOf: 3, seed: "s" }).map((m) => [m.table, m.a, m.b])).toEqual([0, 2, 4, 6].map((i) => [i / 2 + 1, order[i], order[i + 1]]));
  });
  it("odd and even fields: everyone plays once a round, no rematch, never two byes", () => {
    for (let n = 6; n <= 41; n++) {
      for (let salt = 0; salt < 4; salt++) {
        const matches = playSwiss(roster(n), suggestedRounds(n)!, coin(salt), `s${salt}`);
        for (let r = 1; r <= suggestedRounds(n)!; r++) {
          const seen = matches.filter((m) => m.round === r).flatMap((m) => (m.b ? [m.a, m.b] : [m.a]));
          expect(seen.sort()).toEqual(ids(n));
        }
        expect(new Set(pairs(matches)).size).toBe(pairs(matches).length);
        const byes = matches.filter((m) => m.b === null).map((m) => m.a);
        expect(byes).toHaveLength(n % 2 ? suggestedRounds(n)! : 0);
        expect(new Set(byes).size).toBe(byes.length);
      }
    }
  });
  it("gives the bye to the lowest player without one, moving up only to avoid a rematch", () => {
    const matches = playSwiss(roster(9), 1, strongerWins);
    const low = computeStandings({ players: roster(9), matches, bestOf: 3, seed: "s" }).filter((r) => r.byes === 0).at(-1)!;
    expect(pairRound({ round: 2, players: roster(9), matches, bestOf: 3, seed: "s" }).at(-1)).toMatchObject({ a: low.playerId, b: null, table: null });
    // C is last and has had no bye, but A and B have already met: the bye moves up to B.
    const met = [match(1, "A", "B", win("a")), match(1, "C", null, { kind: "missed" })];
    const next = pairRound({ round: 2, players: [{ id: "A" }, { id: "B" }, { id: "C" }], matches: met, bestOf: 3, seed: "s" });
    expect(pairs(next)).toEqual(["A-C"]);
    expect(next.at(-1)).toMatchObject({ a: "B", b: null });
  });
  it("allows a rematch only when nothing else is left, and as few as possible", () => {
    // 4 players have 3 rounds without a rematch; the 4th must repeat.
    const four = playSwiss(roster(4), 4, strongerWins);
    expect(new Set(pairs(four.filter((m) => m.round <= 3))).size).toBe(6);
    expect(new Set(pairs(four)).size).toBe(6);
    // p001 has met everyone, so exactly one rematch is needed.
    const met = ids(6).slice(1).map((id, i) => match(i + 1, "p001", id, win("a")));
    const next = pairRound({ round: 6, players: roster(6), matches: met, bestOf: 3, seed: "s" });
    expect(pairs(next).filter((p) => pairs(met).includes(p))).toHaveLength(1);
  });
  it("gives byes out evenly once everyone has had one", () => {
    const byes = playSwiss(roster(3), 6, strongerWins).filter((m) => m.b === null).map((m) => m.a);
    expect(ids(3).map((id) => byes.filter((b) => b === id).length)).toEqual([2, 2, 2]);
  });
  it("stops pairing dropped players but keeps them in the standings", () => {
    const matches = playSwiss(roster(8), 2, strongerWins);
    const players = roster(8).map((p) => ({ ...p, dropped: p.id === "p003" }));
    const next = pairRound({ round: 3, players, matches, bestOf: 3, seed: "s" });
    expect(next.flatMap((m) => [m.a, m.b])).not.toContain("p003");
    expect(next.filter((m) => m.b === null)).toHaveLength(1);
    expect(computeStandings({ players, matches, bestOf: 3, seed: "s" }).find((r) => r.playerId === "p003")).toMatchObject({ dropped: true });
  });
  it("enters a late player with a loss for every missed round, which is not a bye", () => {
    const matches = [...playSwiss(roster(7), 2, strongerWins), ...missedRounds("late", [1, 2])];
    const players = [...roster(7), { id: "late" }];
    expect(computeStandings({ players, matches, bestOf: 3, seed: "s" }).find((r) => r.playerId === "late")).toMatchObject({ points: 0, losses: 2, byes: 0, gw: 0.33 });
    const next = pairRound({ round: 3, players, matches, bestOf: 3, seed: "s" }).map((m) => (m.a === "late" ? { ...m, result: win("a") } : m.b === "late" ? { ...m, result: win("b") } : strongerWins(m)));
    // One win in three rounds: the missed rounds lower the win rate.
    expect(computeStandings({ players, matches: [...matches, ...next], bestOf: 3, seed: "s" }).find((r) => r.playerId === "late")).toMatchObject({ points: 3, gw: 2 / 6 });
  });
  it("refuses to pair while an earlier result is missing", () => {
    const matches = pairRound({ round: 1, players: roster(4), matches: [], bestOf: 3, seed: "s" });
    expect(() => pairRound({ round: 2, players: roster(4), matches, bestOf: 3, seed: "s" })).toThrow();
  });
  it("stays fast for 128 players over 9 rounds, and for small fields that run out of opponents", () => {
    const start = performance.now();
    expect(new Set(pairs(playSwiss(roster(128), 9, coin(3)))).size).toBe(64 * 9);
    for (let n = 4; n <= 16; n++) playSwiss(roster(n), n + 1, coin(n));
    expect(performance.now() - start).toBeLessThan(5000);
  });
});

describe("top cut", () => {
  const standings = (n: number, dropped: string[] = []) => ids(n).map((playerId, i) => ({ playerId, rank: i + 1, points: 0, wins: 0, losses: 0, omw: 0, gw: 0, ogw: 0, byes: 0, dropped: dropped.includes(playerId) }));
  const seeds = (ms: Match[]) => ms.map((m) => [Number(m.a.slice(1)), Number(m.b!.slice(1))]);

  it("Top 8: 1v8, 4v5, 2v7, 3v6, then winners of consecutive tables", () => {
    const cut = firstCutRound(standings(12), 8);
    expect(seeds(cut)).toEqual([[1, 8], [4, 5], [2, 7], [3, 6]]);
    const done = playCut(standings(12), 8, strongerWins);
    expect(seeds(done.filter((m) => m.round === 2))).toEqual([[1, 4], [2, 3]]);
    expect(seeds(done.filter((m) => m.round === 3))).toEqual([[1, 2]]);
  });
  it("Top 4: 1v4, 2v3; Top 2: 1v2", () => {
    expect(seeds(firstCutRound(standings(12), 4))).toEqual([[1, 4], [2, 3]]);
    expect(seeds(firstCutRound(standings(12), 2))).toEqual([[1, 2]]);
  });
  it("skips dropped players, and refuses a cut larger than the players still in", () => {
    expect(seeds(firstCutRound(standings(12, ["p002"]), 4))).toEqual([[1, 5], [3, 4]]);
    expect(() => firstCutRound(standings(8, ["p002"]), 8)).toThrow();
  });
  it("needs a winner: no double loss, no missing result", () => {
    const cut = firstCutRound(standings(4), 4);
    expect(() => nextCutRound(cut, false)).toThrow();
    expect(() => nextCutRound(cut.map((m) => ({ ...m, result: { kind: "double_loss" as const } })), false)).toThrow();
  });
  it("orders everyone: finalists, semi-finals, quarter-finals, then Swiss", () => {
    const upset = (m: Match): Match => ({ ...m, result: win("b") });
    // 8, 5, 7, 6 win; then 5 and 6; then 6.
    expect(finalOrder(standings(10), playCut(standings(10), 8, upset)).map((id) => Number(id.slice(1)))).toEqual([6, 5, 7, 8, 1, 2, 3, 4, 9, 10]);
    // The third-place match (8 v 7) puts its winner, 7, third; without it Swiss decides (also 7).
    const third = playCut(standings(10), 8, (m) => (m.round === 3 && m.table === 2 ? { ...m, result: { kind: "wo", winner: "a" } } : upset(m)), true);
    expect(finalOrder(standings(10), third).slice(0, 4).map((id) => Number(id.slice(1)))).toEqual([6, 5, 8, 7]);
  });
});

describe("league results", () => {
  const count = (rows: ReturnType<typeof leagueResults>) => PLACEMENTS.map((p) => rows.filter((r) => r.placement === p).length);
  const event = (n: number, size: TopCut, bonus = DEFAULT_BONUS_POINTS) => {
    const players = roster(n);
    const swiss = playSwiss(players, suggestedRounds(n)!, strongerWins);
    const cut = size ? playCut(computeStandings({ players, matches: swiss, bestOf: 3, seed: "s" }), size, strongerWins) : [];
    return leagueResults({ players, swiss, cut, bestOf: 3, seed: "s", bonus });
  };

  it("records WO, double losses, byes and missed rounds in the existing columns", () => {
    const swiss = [
      match(1, "A", "B", { kind: "wo", winner: "a" }), match(1, "C", "D", { kind: "double_loss" }), ...missedRounds("E", [1]),
      match(2, "A", "E", win("a")), match(2, "B", "C", { kind: "double_wo" }), match(2, "D", null, { kind: "bye" }), ...missedRounds("F", [1, 2]),
    ];
    const rows = leagueResults({ players: ["A", "B", "C", "D", "E", "F"].map((id) => ({ id })), swiss, cut: [], bestOf: 3, seed: "s", bonus: DEFAULT_BONUS_POINTS });
    // F never played a round, so F is not a participant and does not raise the multiplier.
    expect(Object.fromEntries(rows.map((r) => [r.userId, [r.wins, r.losses, r.noShowLosses]]))).toEqual({
      A: [2, 0, null], B: [0, 0, 2], C: [0, 1, 1], D: [1, 1, null], E: [0, 1, 1],
    });
  });
  it("gives a placement only to the players in the top cut", () => {
    expect(count(event(30, 8))).toEqual([1, 1, 2, 4, 0, 22]);
    expect(count(event(30, 4))).toEqual([1, 1, 2, 0, 0, 26]);
    expect(count(event(30, 2))).toEqual([1, 1, 0, 0, 0, 28]);
  });
  it("without a top cut, Swiss places 1 to 8 get it, and Top 16 only when it pays", () => {
    expect(count(event(29, 0))).toEqual([1, 1, 2, 4, 0, 21]);
    expect(count(event(29, 0, { ...DEFAULT_BONUS_POINTS, top16: 5 }))).toEqual([1, 1, 2, 4, 8, 13]);
    expect(count(event(30, 8, { ...DEFAULT_BONUS_POINTS, top16: 5 }))).toEqual([1, 1, 2, 4, 0, 22]);
  });

  it("30 players, 5 rounds, Top 8 and a drop after round 3: the shape and points of the December event", () => {
    let players = roster(30);
    const swiss = playSwiss(players, 3, strongerWins);
    const dropped = computeStandings({ players, matches: swiss, bestOf: 3, seed: "s" }).filter((r) => r.wins === 1).at(-1)!.playerId;
    players = players.map((p) => ({ ...p, dropped: p.id === dropped }));
    for (const round of [4, 5]) swiss.push(...pairRound({ round, players, matches: swiss, bestOf: 3, seed: "s" }).map(strongerWins));
    const cut = playCut(computeStandings({ players, matches: swiss, bestOf: 3, seed: "s" }), 8, strongerWins);
    const rows = leagueResults({ players, swiss, cut, bestOf: 3, seed: "s", bonus: DEFAULT_BONUS_POINTS });

    expect(rows).toHaveLength(30);
    expect(count(rows)).toEqual([1, 1, 2, 4, 0, 22]);
    expect(rows.reduce((s, r) => s + r.wins!, 0)).toBe(75);
    expect(rows.reduce((s, r) => s + r.losses!, 0)).toBe(73);
    expect(rows.every((r) => r.noShowLosses === null)).toBe(true);
    // The existing results screen accepts the rows, and the existing formula scores them.
    expect(checkResults(rows, new Set(ids(30)))).toBeNull();
    const placements = rows.map((r) => r.placement!);
    const points = (r: (typeof rows)[number]) => pointsFor({ ...r, place: placeOfPlacement(r.placement!, placements) }, DEFAULT_BONUS_POINTS, rows.length);
    expect(rows[0]).toEqual({ userId: "p001", placement: "champion", wins: 5, losses: 0, noShowLosses: null });
    expect(points(rows[0]!)).toBe(5250);
    expect(rows.find((r) => r.userId === dropped)).toMatchObject({ wins: 1, losses: 2, placement: "none" });
    expect(points(rows.find((r) => r.userId === dropped)!)).toBe(270);
  });
});
