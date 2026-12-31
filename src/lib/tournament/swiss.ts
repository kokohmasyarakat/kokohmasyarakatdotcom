// Swiss rules for live tournaments: match results, standings and pairings. Pure: no database, no
// clock, no UI. Standings are always computed from the matches. The points here (win 3, loss 0) only
// rank players during an event; league points are a separate system in src/lib/leaderboard.ts.

export const MATCH_WIN_POINTS = 3;
/** The minimum any win percentage counts as. */
export const MIN_WIN_RATE = 0.33;

/** What decides the standings, in order. Reorder this list to change the rules. */
export const TIEBREAKERS = ["points", "omw", "gw", "ogw"] as const;
export type Tiebreaker = (typeof TIEBREAKERS)[number];

export type BestOf = 1 | 3;
export type Side = "a" | "b";
export type Player = { id: string; dropped?: boolean };

/** There are no draws. `wo`: the other side did not show up. `missed`: a round before a late player entered. */
export type MatchResult =
  | { kind: "win"; winner: Side; games: readonly [a: number, b: number] }
  | { kind: "wo"; winner: Side }
  | { kind: "double_loss" }
  | { kind: "double_wo" }
  | { kind: "bye" }
  | { kind: "missed" };

/** `b` and `table` are null for a bye or a missed round. `result` is null until it is entered. */
export type Match = { round: number; table: number | null; a: string; b: string | null; result: MatchResult | null };

export type StandingRow = {
  playerId: string;
  rank: number;
  points: number;
  wins: number;
  losses: number;
  /** Opponents' match win %, game win % and opponents' game win %, each 0 to 1. */
  omw: number;
  gw: number;
  ogw: number;
  byes: number;
  dropped: boolean;
};

const winGames = (bestOf: BestOf) => (bestOf === 3 ? 2 : 1);

/** Whether a result can be entered for a match. A Bo3 stopped by time may end 1-0, but never level. */
export function isValidResult(match: Pick<Match, "b">, result: MatchResult, bestOf: BestOf): boolean {
  if (match.b === null) return result.kind === "bye" || result.kind === "missed";
  if (result.kind === "bye" || result.kind === "missed") return false;
  if (result.kind !== "win") return true;
  const [a, b] = result.games;
  const [won, lost] = result.winner === "a" ? [a, b] : [b, a];
  return Number.isInteger(won) && Number.isInteger(lost) && lost >= 0 && won > lost && won <= winGames(bestOf);
}

/** Games won by each side. A bye, WO, double loss or missed round counts as a full score (2-0 or 1-0). */
function gamesOf(result: MatchResult, bestOf: BestOf): { a: number; b: number; played: number } {
  const full = winGames(bestOf);
  if (result.kind === "win") return { a: result.games[0], b: result.games[1], played: result.games[0] + result.games[1] };
  if (result.kind === "bye") return { a: full, b: 0, played: full };
  if (result.kind === "wo") return { a: result.winner === "a" ? full : 0, b: result.winner === "b" ? full : 0, played: full };
  return { a: 0, b: 0, played: full };
}

export function sideWins(result: MatchResult, side: Side): boolean {
  if (result.kind === "bye") return side === "a";
  return (result.kind === "win" || result.kind === "wo") && result.winner === side;
}

/** The rounds a player missed before entering (or while dropped), as losses that count as played. */
export const missedRounds = (playerId: string, rounds: readonly number[]): Match[] =>
  rounds.map((round) => ({ round, table: null, a: playerId, b: null, result: { kind: "missed" } }));

/** A 53-bit string hash (cyrb53): the same text always gives the same number, on every machine. */
function hash(text: string): number {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

/** A random but repeatable order. It does not depend on the order the players are passed in. */
function drawOrder(seed: string) {
  return (x: string, y: string) => hash(`${seed}:${x}`) - hash(`${seed}:${y}`) || (x < y ? -1 : 1);
}

// Rounded so equal averages added up in a different order still compare as equal.
const rate = (points: number, max: number) => Math.max(MIN_WIN_RATE, points / max);
const average = (xs: number[]) => (xs.length ? Math.round((xs.reduce((s, x) => s + x, 0) / xs.length) * 1e9) / 1e9 : MIN_WIN_RATE);

/** Everyone in order, dropped players included. Matches without a result yet are left out. */
export function computeStandings(input: {
  players: readonly Player[];
  matches: readonly Match[];
  bestOf: BestOf;
  seed: string;
  tiebreakers?: readonly Tiebreaker[];
}): StandingRow[] {
  const { players, matches, bestOf, seed, tiebreakers = TIEBREAKERS } = input;
  const totals = new Map(players.map((p) => [p.id, { rounds: 0, wins: 0, gamesWon: 0, games: 0, byes: 0, opponents: [] as string[] }]));
  for (const m of matches) {
    if (!m.result) continue;
    const games = gamesOf(m.result, bestOf);
    for (const side of ["a", "b"] as const) {
      const t = totals.get(m[side] ?? "");
      if (!t) continue;
      t.rounds++;
      t.games += games.played;
      t.gamesWon += games[side];
      if (sideWins(m.result, side)) t.wins++;
      if (m.result.kind === "bye") t.byes++;
      const opponent = side === "a" ? m.b : m.a;
      if (opponent !== null) t.opponents.push(opponent);
    }
  }
  const mw = (id: string) => { const t = totals.get(id); return t?.rounds ? rate(t.wins, t.rounds) : MIN_WIN_RATE; };
  const gw = (id: string) => { const t = totals.get(id); return t?.games ? rate(t.gamesWon, t.games) : MIN_WIN_RATE; };

  const byDraw = drawOrder(`${seed}:tie`);
  return players
    .map((p) => {
      const t = totals.get(p.id)!;
      return {
        playerId: p.id, rank: 0, points: t.wins * MATCH_WIN_POINTS, wins: t.wins, losses: t.rounds - t.wins,
        omw: average(t.opponents.map(mw)), gw: gw(p.id), ogw: average(t.opponents.map(gw)), byes: t.byes, dropped: Boolean(p.dropped),
      };
    })
    .sort((x, y) => {
      for (const k of tiebreakers) if (x[k] !== y[k]) return y[k] - x[k];
      return byDraw(x.playerId, y.playerId);
    })
    .map((row, i) => ({ ...row, rank: i + 1 }));
}

/** Suggested Swiss rounds; the TO may choose another number. Null when there are too few players. */
export function suggestedRounds(players: number): number | null {
  if (players < 4) return null;
  return Math.max(3, Math.ceil(Math.log2(players)));
}

const pairKey = (x: string, y: string) => (x < y ? `${x}|${y}` : `${y}|${x}`);

/**
 * Pairs `order` from the top down with at most `rematches` rematches, or returns null. Everyone left
 * is remembered when it fails, so a dead end is never searched twice.
 * shortcut: exhaustive search, instant up to 10 rounds but seconds or more past about 20 rounds with
 * 23+ players; cap the rounds a TO can choose at 10, or switch to a blossom matching if that grows.
 */
function pairWithin(order: readonly string[], played: ReadonlySet<string>, rematches: number): [string, string][] | null {
  const dead = new Set<string>();
  const search = (left: readonly string[], budget: number): [string, string][] | null => {
    if (left.length === 0) return [];
    const key = `${budget}:${left.join()}`;
    if (dead.has(key)) return null;
    const [first, ...rest] = left as [string, ...string[]];
    for (const allowRematch of budget > 0 ? [false, true] : [false]) {
      for (let i = 0; i < rest.length; i++) {
        if (played.has(pairKey(first, rest[i]!)) !== allowRematch) continue;
        const others = search([...rest.slice(0, i), ...rest.slice(i + 1)], allowRematch ? budget - 1 : budget);
        if (others) return [[first, rest[i]!], ...others];
      }
    }
    dead.add(key);
    return null;
  };
  return search(order, rematches);
}

/**
 * The pairings of one Swiss round. Round 1 is a random draw from the seed (`attempt` gives another
 * draw when the TO regenerates it); later rounds go down the standings. With an odd number the bye
 * goes to the lowest player among those with the fewest byes, moving up only when that avoids a
 * rematch. A rematch happens only when no pairing without one exists, and then as few as possible.
 */
export function pairRound(input: { round: number; players: readonly Player[]; matches: readonly Match[]; bestOf: BestOf; seed: string; attempt?: number }): Match[] {
  const { round, players, bestOf, seed, attempt = 1 } = input;
  const matches = input.matches.filter((m) => m.round < round);
  if (matches.some((m) => !m.result)) throw new Error("An earlier round still has matches without a result");
  const active = computeStandings({ players, matches, bestOf, seed }).filter((s) => !s.dropped);
  if (active.length < 2) throw new Error("A round needs at least 2 players");
  const order = active.map((s) => s.playerId);
  if (round === 1) order.sort(drawOrder(`${seed}:round1:${attempt}`));

  const played = new Set(matches.flatMap((m) => (m.b === null ? [] : [pairKey(m.a, m.b)])));
  const byes = new Map(active.map((s) => [s.playerId, s.byes]));
  const fewest = Math.min(...byes.values());
  const byeOptions = order.length % 2 ? order.filter((id) => byes.get(id) === fewest).reverse() : [null];

  for (let rematches = 0; ; rematches++) {
    for (const bye of byeOptions) {
      const pairs = pairWithin(order.filter((id) => id !== bye), played, rematches);
      if (!pairs) continue;
      const paired: Match[] = pairs.map(([a, b], i) => ({ round, table: i + 1, a, b, result: null }));
      return bye === null ? paired : [...paired, { round, table: null, a: bye, b: null, result: { kind: "bye" } }];
    }
  }
}
