// Turns a finished live event into the rows an admin otherwise types into the results grid. League
// points are not calculated here: that stays in src/lib/leaderboard.ts.
import type { BonusPoints, Placement } from "@/db/schema";
import type { ResultRow } from "@/lib/domain/results-input";
import { placementFromPlace } from "@/lib/leaderboard";
import { computeStandings, type BestOf, type Match, type MatchResult, type Player, type Side, sideWins } from "@/lib/tournament/swiss";
import { finalOrder } from "@/lib/tournament/top-cut";

/** How one Swiss match counts in the league: a bye is a win, and not showing up (or missing a round) a WO. */
function leagueColumn(result: MatchResult, side: Side): "wins" | "losses" | "noShowLosses" {
  if (sideWins(result, side)) return "wins";
  return result.kind === "wo" || result.kind === "double_wo" || result.kind === "missed" ? "noShowLosses" : "losses";
}

/**
 * One row per participant, best first. A participant was paired (or had a bye) at least once. Only
 * Swiss matches count towards W, L and WO; the top cut decides the placement. With a top cut only its
 * players get a placement; without one the Swiss order gives Champion through Top 8 (and Top 16 when
 * the tournament pays a bonus for it).
 */
export function leagueResults(input: { players: readonly Player[]; swiss: readonly Match[]; cut: readonly Match[]; bestOf: BestOf; seed: string; bonus: BonusPoints }): ResultRow[] {
  const { players, swiss, cut, bestOf, seed, bonus } = input;
  if (swiss.some((m) => !m.result)) throw new Error("A Swiss match has no result yet");
  const paired = new Set(swiss.filter((m) => m.result!.kind !== "missed").flatMap((m) => [m.a, m.b]));
  const order = finalOrder(computeStandings({ players, matches: swiss, bestOf, seed }), cut).filter((id) => paired.has(id));
  const placed = cut.length ? cut.filter((m) => m.round === 1).length * 2 : bonus.top16 > 0 ? 16 : 8;

  return order.map((userId, i) => {
    const count = { wins: 0, losses: 0, noShowLosses: 0 };
    for (const m of swiss) {
      if (m.a === userId) count[leagueColumn(m.result!, "a")]++;
      else if (m.b === userId) count[leagueColumn(m.result!, "b")]++;
    }
    const placement: Placement = i < placed ? placementFromPlace(i + 1) : "none";
    // Results without a WO are entered with the cell empty, and the site shows that as "-".
    return { userId, placement, wins: count.wins, losses: count.losses, noShowLosses: count.noShowLosses || null };
  });
}
