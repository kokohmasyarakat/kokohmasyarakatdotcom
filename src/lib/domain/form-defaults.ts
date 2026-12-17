import { DEFAULT_BONUS_POINTS, type series, type tournaments } from "@/db/schema";
import { activeTiebreakers } from "@/lib/leaderboard";
import { BONUS_KEYS } from "./forms";
import { toWibLocal } from "./wib";

type SeriesRow = typeof series.$inferSelect;
type TournamentRow = typeof tournaments.$inferSelect;

const s = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const box = (v: boolean) => (v ? "on" : "");

/** The admin series form's starting values, as the strings the inputs hold. */
export function seriesDefaults(row?: SeriesRow): Record<string, string> {
  const tb = row ? activeTiebreakers(row.tiebreakers) : ["most_wins", "best_single_finish"];
  return {
    name: s(row?.name),
    slug: s(row?.slug),
    description: s(row?.description),
    season: s(row ? (row.season ?? row.seasonYear) : new Date().getFullYear() + 1),
    status: row?.status ?? "draft",
    bestNCount: s(row?.bestNCount),
    tiebreaker1: s(tb[0]),
    tiebreaker2: s(tb[1]),
  };
}

/** The admin tournament form's starting values; times are shown in WIB. */
export function tournamentDefaults(row?: TournamentRow, seriesId?: string): Record<string, string> {
  return {
    seriesId: s(row ? row.seriesId : seriesId),
    name: s(row?.name),
    slug: s(row?.slug),
    description: s(row?.description),
    format: s(row?.format),
    rules: s(row?.rules),
    startsAt: toWibLocal(row?.startsAt),
    endsAt: toWibLocal(row?.endsAt),
    isOnline: box(row?.isOnline ?? false),
    venueName: s(row?.venueName),
    venueAddress: s(row?.venueAddress),
    venueMapUrl: s(row?.venueMapUrl),
    capacity: s(row?.capacity),
    waitlistEnabled: box(row?.waitlistEnabled ?? true),
    registrationOpensAt: toWibLocal(row?.registrationOpensAt),
    registrationClosesAt: toWibLocal(row?.registrationClosesAt),
    requiresApproval: box(row?.requiresApproval ?? false),
    entryFeeAmount: s(row?.entryFeeAmount),
    entryFeeNotes: s(row?.entryFeeNotes),
    ...Object.fromEntries(BONUS_KEYS.map((k) => [`bonus_${k}`, s((row?.bonusPoints ?? DEFAULT_BONUS_POINTS)[k])])),
  };
}
