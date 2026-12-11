// All ranking logic in one pure module (BRIEF 5.5). No database, no clock: the caller passes the
// rows in, so every rule here is covered by unit tests. Change scoring here and nowhere else.
import type { PointsTableRow, Tiebreaker } from "@/db/schema";

/** round((points_table[place] or participation_points) * multiplier). Multiplier is stored x100. */
export function pointsFor(place: number, table: PointsTableRow[], participationPoints: number, multiplierX100: number) {
  const base = table.find((r) => r.place === place)?.points ?? participationPoints;
  return Math.round((base * multiplierX100) / 100);
}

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

/** One published result. `startsAt` orders tournaments; `registeredAt` feeds the earliest_registration tiebreaker. */
export type ResultInput = {
  userId: string;
  tournamentId: string;
  startsAt: number;
  place: number;
  pointsAwarded: number;
  registeredAt: number | null;
};

export type Standing = {
  userId: string;
  rank: number;
  /** Counted total: all results, or the best N. */
  total: number;
  eventsPlayed: number;
  firstPlaces: number;
  bestFinish: number;
  /** Positive = moved up since before the most recent tournament; null = new on the board. */
  rankChange: number | null;
};

type Agg = Omit<Standing, "rank" | "rankChange"> & { earliestRegistration: number };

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
      bestFinish: Math.min(...rs.map((r) => r.place)),
      earliestRegistration: Math.min(...rs.map((r) => r.registeredAt ?? Number.MAX_SAFE_INTEGER)),
    };
  });
}

/** Negative when a ranks above b. */
function compare(a: Agg, b: Agg, tiebreakers: Tiebreaker[]): number {
  if (a.total !== b.total) return b.total - a.total;
  for (const t of tiebreakers) {
    const d =
      t === "most_wins" ? b.firstPlaces - a.firstPlaces
      : t === "best_single_finish" ? a.bestFinish - b.bestFinish
      : t === "most_events_played" ? b.eventsPlayed - a.eventsPlayed
      : a.earliestRegistration - b.earliestRegistration;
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
  return current.map(({ earliestRegistration: _e, ...s }) => ({
    ...s,
    rankChange: distinctTournaments < 2 || !prev.has(s.userId) ? (distinctTournaments < 2 ? 0 : null) : prev.get(s.userId)! - s.rank,
  }));
}
