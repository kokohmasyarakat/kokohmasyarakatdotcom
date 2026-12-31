// The top cut: a single elimination bracket from the Swiss standings, and the final order. Pure.
import { type Match, type Side, sideWins, type StandingRow } from "@/lib/tournament/swiss";

export const TOP_CUTS = [0, 2, 4, 8] as const;
export type TopCut = (typeof TOP_CUTS)[number];

/** Seeds per table. Winners of tables 1 and 2 meet next, then of tables 3 and 4. */
const SEEDS: Record<Exclude<TopCut, 0>, readonly (readonly [number, number])[]> = {
  2: [[1, 2]],
  4: [[1, 4], [2, 3]],
  8: [[1, 8], [4, 5], [2, 7], [3, 6]],
};

const table = (round: number, i: number, a: string, b: string): Match => ({ round, table: i + 1, a, b, result: null });

/** The first bracket round from the top of the Swiss standings, skipping dropped players. */
export function firstCutRound(standings: readonly StandingRow[], size: Exclude<TopCut, 0>): Match[] {
  const seeds = standings.filter((s) => !s.dropped).slice(0, size);
  if (seeds.length < size) throw new Error(`A top ${size} needs ${size} players still in`);
  return SEEDS[size].map(([x, y], i) => table(1, i, seeds[x - 1]!.playerId, seeds[y - 1]!.playerId));
}

/** Winner and loser of a bracket match. Someone must advance, so a double loss is not a result here. */
function decided(m: Match) {
  const winner = (["a", "b"] as const).find((s: Side) => m.result && sideWins(m.result, s));
  if (!winner || m.b === null) throw new Error(`Top cut round ${m.round}, table ${m.table} has no winner`);
  return winner === "a" ? { winner: m.a, loser: m.b } : { winner: m.b, loser: m.a };
}

const roundOf = (cut: readonly Match[], round: number) => cut.filter((m) => m.round === round).sort((x, y) => x.table! - y.table!);
const lastRound = (cut: readonly Match[]) => Math.max(...cut.map((m) => m.round));
const finalRound = (cut: readonly Match[]) => Math.log2(roundOf(cut, 1).length) + 1;

/** How many players are left in a bracket round: 8 for a quarter-final, 4 for a semi-final, 2 for the final. */
export const playersLeft = (firstRoundTables: number, round: number) => (firstRoundTables * 2) / 2 ** (round - 1);

/** Whether the final, and the third-place match when there is one, have been decided. */
export const cutFinished = (cut: readonly Match[]) => cut.length > 0 && lastRound(cut) === finalRound(cut) && roundOf(cut, lastRound(cut)).every((m) => m.result);

/** The next bracket round, or null after the final. The final is table 1, a third-place match table 2. */
export function nextCutRound(cut: readonly Match[], thirdPlaceMatch: boolean): Match[] | null {
  const round = lastRound(cut);
  if (round === finalRound(cut)) return null;
  const done = roundOf(cut, round).map(decided);
  const next: Match[] = [];
  for (let i = 0; i < done.length; i += 2) next.push(table(round + 1, i / 2, done[i]!.winner, done[i + 1]!.winner));
  if (thirdPlaceMatch && done.length === 2) next.push(table(round + 1, 1, done[0]!.loser, done[1]!.loser));
  return next;
}

/**
 * Every player from first to last: the finalists, then the players knocked out in each earlier round
 * (by Swiss standing, or by the third-place match), then everyone else by Swiss standing.
 */
export function finalOrder(standings: readonly StandingRow[], cut: readonly Match[]): string[] {
  const swiss = standings.map((s) => s.playerId);
  if (cut.length === 0) return swiss;
  const last = finalRound(cut);
  if (lastRound(cut) !== last) throw new Error("The top cut is not finished");
  const order: string[] = [];
  for (const m of roundOf(cut, last)) { const { winner, loser } = decided(m); order.push(winner, loser); }
  for (let round = last - 1; round >= 1; round--) {
    const out = new Set(roundOf(cut, round).map((m) => decided(m).loser));
    order.push(...swiss.filter((id) => out.has(id) && !order.includes(id)));
  }
  return [...order, ...swiss.filter((id) => !order.includes(id))];
}
