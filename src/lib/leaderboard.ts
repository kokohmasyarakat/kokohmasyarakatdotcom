// All ranking logic in one pure module (BRIEF 5.5). No database, no clock: the caller passes the
// rows in, so every rule here is covered by unit tests. Change scoring here and nowhere else.
import { PLACEMENTS, TIEBREAKERS, type BonusPoints, type Placement, type Tiebreaker } from "@/db/schema";

export const WIN_POINTS = 5;
export const LOSS_POINTS = 2;
export const NO_SHOW_LOSS_POINTS = 1;

/** Bonus for a place: 1st champion, 2nd runner-up, 3rd-4th top 4, 5th-8th top 8, 9th-16th top 16, else 0. */
export function bonusFor(place: number, bonus: BonusPoints) {
  if (place === 1) return bonus.champion;
  if (place === 2) return bonus.runnerUp;
  if (place <= 4) return bonus.top4;
  if (place <= 8) return bonus.top8;
  if (place <= 16) return bonus.top16;
  return 0;
}

/** The placement band a place falls in (for results saved before placements were picked). */
export function placementFromPlace(place: number): Placement {
  if (place === 1) return "champion";
  if (place === 2) return "runnerUp";
  if (place <= 4) return "top4";
  if (place <= 8) return "top8";
  if (place <= 16) return "top16";
  return "none";
}

/** How many players each placement can hold. */
export const PLACEMENT_LIMITS: Record<Placement, number> = { champion: 1, runnerUp: 1, top4: 2, top8: 4, top16: 8, none: Infinity };

/** The bonus a placement earns on a tournament. */
export const bonusOfPlacement = (placement: Placement, bonus: BonusPoints) => (placement === "none" ? 0 : bonus[placement]);

/**
 * Places from picked placements: everyone in a band shares the place after the bands above it
 * (champion 1, runner-up 2, top 4 both 3, top 8 all 5, ...), so validatePlaces always holds.
 */
export function placeOfPlacement(placement: Placement, all: readonly Placement[]) {
  const rankOf = PLACEMENTS.indexOf(placement);
  return 1 + all.filter((p) => PLACEMENTS.indexOf(p) < rankOf).length;
}

export type MatchRecord = { place: number; placement?: Placement | null; wins: number | null; losses: number | null; noShowLosses: number | null };

export const matchScore = (r: Pick<MatchRecord, "wins" | "losses" | "noShowLosses">) =>
  (r.wins ?? 0) * WIN_POINTS + (r.losses ?? 0) * LOSS_POINTS + (r.noShowLosses ?? 0) * NO_SHOW_LOSS_POINTS;

/** The placement bonus of one result: from its picked placement, else from its place. */
export const resultBonus = (r: Pick<MatchRecord, "place" | "placement">, bonus: BonusPoints) =>
  r.placement ? bonusOfPlacement(r.placement, bonus) : bonusFor(r.place, bonus);

/**
 * The bonus inside a stored final score, so the Bonus column always agrees with the score shown
 * next to it even after the tournament's bonus table is edited without recalculating.
 */
export function storedBonus(r: Pick<MatchRecord, "wins" | "losses" | "noShowLosses"> & { pointsAwarded: number | null }, participants: number) {
  return r.pointsAwarded == null || participants === 0 ? null : r.pointsAwarded / participants - matchScore(r);
}

/**
 * One player's final score for one tournament:
 * (5 x wins + 2 x losses + 1 x no-show losses + placement bonus) x number of participants.
 */
export function pointsFor(r: MatchRecord, bonus: BonusPoints, participants: number) {
  return (matchScore(r) + resultBonus(r, bonus)) * participants;
}

/** Drops tiebreakers an older series may still store but the scoring no longer uses. */
export const activeTiebreakers = (list: readonly string[]) => list.filter((t): t is Tiebreaker => (TIEBREAKERS as readonly string[]).includes(t));

/**
 * Checks a tournament's places: every place is a whole number from 1, ties share a place and skip
 * the places after them (1, 2, 3, 3, 5). Returns null when fine, or the first wrong place.
 */
export function validatePlaces(places: number[]): { expected: number; got: number } | null {
  const sorted = [...places].sort((a, b) => a - b);
  for (let i = 0; i < sorted.length; i++) {
    const got = sorted[i]!;
    const tieWithPrevious = i > 0 && got === sorted[i - 1];
    if (!Number.isInteger(got) || (!tieWithPrevious && got !== i + 1)) return { expected: tieWithPrevious ? sorted[i - 1]! : i + 1, got };
  }
  return null;
}

export type SeriesRules = { countingRule: "all" | "best_n"; bestNCount: number | null; tiebreakers: Tiebreaker[] };

/** One published result. `startsAt` orders tournaments. */
export type ResultInput = {
  userId: string;
  tournamentId: string;
  startsAt: number;
  place: number;
  /** The picked placement; older rows without one fall back to the band of their place. */
  placement?: Placement | null;
  pointsAwarded: number;
};

export type Standing = {
  userId: string;
  rank: number;
  /** Counted total: the best X results (X set per series), or all of them on an older series without X. */
  total: number;
  eventsPlayed: number;
  firstPlaces: number;
  /** The best placement band reached in any tournament of the series. */
  bestFinish: Placement;
  /** Positive = moved up since before the most recent tournament; null = new on the board. */
  rankChange: number | null;
};

type Agg = Omit<Standing, "rank" | "rankChange">;

function aggregate(rows: ResultInput[], rules: SeriesRules): Agg[] {
  const byUser = new Map<string, ResultInput[]>();
  for (const r of rows) byUser.set(r.userId, [...(byUser.get(r.userId) ?? []), r]);
  return [...byUser].map(([userId, rs]) => {
    const points = rs.map((r) => r.pointsAwarded).sort((a, b) => b - a);
    const counted = rules.countingRule === "best_n" && rules.bestNCount ? points.slice(0, rules.bestNCount) : points;
    return {
      userId,
      total: counted.reduce((s, p) => s + p, 0),
      eventsPlayed: rs.length,
      firstPlaces: rs.filter((r) => r.place === 1).length,
      bestFinish: PLACEMENTS[Math.min(...rs.map((r) => PLACEMENTS.indexOf(r.placement ?? placementFromPlace(r.place))))]!,
    };
  });
}

/** Negative when a ranks above b. */
function compare(a: Agg, b: Agg, tiebreakers: Tiebreaker[]): number {
  if (a.total !== b.total) return b.total - a.total;
  for (const t of activeTiebreakers(tiebreakers)) {
    const d = t === "most_wins" ? b.firstPlaces - a.firstPlaces : PLACEMENTS.indexOf(a.bestFinish) - PLACEMENTS.indexOf(b.bestFinish);
    if (d !== 0) return d;
  }
  return 0;
}

function rank(rows: ResultInput[], rules: SeriesRules): (Agg & { rank: number })[] {
  const sorted = aggregate(rows, rules).sort((a, b) => compare(a, b, rules.tiebreakers) || a.userId.localeCompare(b.userId));
  // Still tied after every tiebreaker: same rank, and the next rank skips (1, 2, 2, 4).
  return sorted.map((s, i) => ({ ...s, rank: i > 0 && compare(sorted[i - 1]!, s, rules.tiebreakers) === 0 ? -1 : i + 1 })).map((s, i, all) => {
    if (s.rank !== -1) return s;
    let j = i;
    while (all[j]!.rank === -1) j--;
    return { ...s, rank: all[j]!.rank };
  });
}

/**
 * The series leaderboard. Players appear once they have at least one published result. The rank
 * change compares with the board before the most recent tournament (by start time).
 */
export function computeLeaderboard(rows: ResultInput[], rules: SeriesRules): Standing[] {
  const current = rank(rows, rules);
  const latest = rows.reduce<ResultInput | null>((m, r) => (!m || r.startsAt > m.startsAt ? r : m), null);
  const before = latest ? rank(rows.filter((r) => r.tournamentId !== latest.tournamentId), rules) : [];
  const prev = new Map(before.map((s) => [s.userId, s.rank]));
  const distinctTournaments = new Set(rows.map((r) => r.tournamentId)).size;
  return current.map((s) => ({
    ...s,
    rankChange: distinctTournaments < 2 || !prev.has(s.userId) ? (distinctTournaments < 2 ? 0 : null) : prev.get(s.userId)! - s.rank,
  }));
}
