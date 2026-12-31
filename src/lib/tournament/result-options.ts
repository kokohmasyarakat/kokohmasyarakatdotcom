// The results a TO can choose for a match, and a short text for each one. Pure.
import type { BestOf, MatchResult } from "@/lib/tournament/swiss";

/** The same text for the same result; empty for a match without one. */
export function resultKey(r: MatchResult | null): string {
  if (!r) return "";
  return [r.kind, "winner" in r ? r.winner : "", "games" in r ? r.games.join("-") : ""].filter(Boolean).join(":");
}

/** Winner's games first. 1-0 in a best of 3 is a match that ran out of time. */
const SCORES: Record<BestOf, readonly (readonly [number, number])[]> = { 1: [[1, 0]], 3: [[2, 0], [2, 1], [1, 0]] };

/** Every result the rules allow. In the top cut someone has to advance, so both cannot lose there. */
export function resultOptions(bestOf: BestOf, topCut: boolean): Exclude<MatchResult, { kind: "bye" | "missed" }>[] {
  return [
    ...(["a", "b"] as const).flatMap((winner) => SCORES[bestOf].map(([w, l]) => ({ kind: "win" as const, winner, games: (winner === "a" ? [w, l] : [l, w]) as [number, number] }))),
    { kind: "wo", winner: "a" },
    { kind: "wo", winner: "b" },
    ...(topCut ? [] : [{ kind: "double_loss" as const }, { kind: "double_wo" as const }]),
  ];
}
