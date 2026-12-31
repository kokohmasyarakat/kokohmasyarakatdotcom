// What the public live page shows. Players are numbers into `players`, so account ids stay on the
// server, and everything comes from published rounds: a draft is never part of it.
import "server-only";
import { and, eq, ne } from "drizzle-orm";
import type { Db } from "@/db";
import { liveEvents, livePlayers, type RoundStage, tournaments, users } from "@/db/schema";
import { engineInput, loadLiveEvent, type LiveState, publishedState } from "@/lib/live-events";
import { computeStandings, type MatchResult, type StandingRow } from "@/lib/tournament/swiss";
import { cutFinished, finalOrder, playersLeft } from "@/lib/tournament/top-cut";

export type LiveViewMatch = { table: number | null; a: number; b: number | null; result: MatchResult | null };
export type LiveViewRound = {
  stage: RoundStage;
  round: number;
  /** Players left in a top cut round: 8, 4 or 2. */
  left: number | null;
  endsAt: number | null;
  matches: LiveViewMatch[];
};
export type LiveView = {
  version: number;
  swissRounds: number;
  /** Display names; null for a deleted account. */
  players: (string | null)[];
  rounds: LiveViewRound[];
  standings: (Omit<StandingRow, "playerId" | "byes"> & { player: number })[];
  /** The top cut players from first to last, once the final is decided. */
  places: number[] | null;
};

/** The version of a public tournament's live event, or null without one. Every open phone asks this every few seconds. */
export async function liveVersion(db: Db, slug: string): Promise<number | null> {
  const row = await db
    .select({ version: liveEvents.version })
    .from(tournaments)
    .innerJoin(liveEvents, eq(liveEvents.tournamentId, tournaments.id))
    .where(and(eq(tournaments.slug, slug), ne(tournaments.status, "draft")))
    .get();
  return row?.version ?? null;
}

export function toLiveView(full: LiveState, names: ReadonlyMap<string, string | null>): LiveView {
  // Late players come last, so a number keeps meaning the same person on a phone that is already open.
  const state = publishedState({ ...full, players: [...full.players].sort((x, y) => +x.createdAt - +y.createdAt || (x.userId < y.userId ? -1 : 1)) });
  const { players, swiss, cut, bestOf, seed } = engineInput(state);
  const number = new Map(players.map((p, i) => [p.id, i]));
  const n = (id: string) => number.get(id)!;
  const standings = swiss.length ? computeStandings({ players, matches: swiss, bestOf, seed }) : [];
  const firstCut = cut.filter((m) => m.round === 1).length;
  return {
    version: full.event.version,
    swissRounds: full.event.rounds,
    players: players.map((p) => names.get(p.id) ?? null),
    rounds: (["swiss", "top_cut"] as const).flatMap((stage) =>
      state.rounds.filter((r) => r.stage === stage).map((r) => ({
        stage,
        round: r.round,
        left: stage === "top_cut" ? playersLeft(firstCut, r.round) : null,
        endsAt: r.endsAt?.getTime() ?? null,
        matches: state.matches.filter((m) => m.stage === stage && m.round === r.round).map((m) => ({ table: m.tableNo, a: n(m.playerA), b: m.playerB === null ? null : n(m.playerB), result: m.result })),
      })),
    ),
    standings: standings.map((s) => ({ player: n(s.playerId), rank: s.rank, points: s.points, wins: s.wins, losses: s.losses, omw: s.omw, gw: s.gw, ogw: s.ogw, dropped: s.dropped })),
    places: cutFinished(cut) ? finalOrder(standings, cut).slice(0, firstCut * 2).map(n) : null,
  };
}

export async function loadLiveView(db: Db, tournamentId: string): Promise<LiveView | null> {
  const state = await loadLiveEvent(db, tournamentId);
  if (!state) return null;
  // After the event, so a player who was just added has a name too.
  const names = await db
    .select({ id: users.id, displayName: users.displayName, deletedAt: users.deletedAt })
    .from(livePlayers)
    .innerJoin(users, eq(users.id, livePlayers.userId))
    .where(eq(livePlayers.tournamentId, tournamentId));
  return toLiveView(state, new Map(names.map((u) => [u.id, u.deletedAt ? null : u.displayName])));
}
