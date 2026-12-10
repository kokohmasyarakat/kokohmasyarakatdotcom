import type { series, tournaments } from "@/db/schema";
import { formatMultiplier } from "./forms";
import { DEFAULT_PARTICIPATION_POINTS, DEFAULT_POINTS_TABLE_TEXT, formatPointsTable } from "./points-table";
import { toWibLocal } from "./wib";

type SeriesRow = typeof series.$inferSelect;
type TournamentRow = typeof tournaments.$inferSelect;

const s = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const box = (v: boolean) => (v ? "on" : "");

/** The admin series form's starting values, as the strings the inputs hold. */
export function seriesDefaults(row?: SeriesRow): Record<string, string> {
  const tb = row?.tiebreakers ?? ["most_wins", "best_single_finish", "most_events_played", "earliest_registration"];
  return {
    name: s(row?.name),
    slug: s(row?.slug),
    description: s(row?.description),
    seasonYear: s(row?.seasonYear ?? new Date().getFullYear() + 1),
    status: row?.status ?? "draft",
    pointsTable: row ? formatPointsTable(row.pointsTable) : DEFAULT_POINTS_TABLE_TEXT,
    participationPoints: s(row ? row.participationPoints : DEFAULT_PARTICIPATION_POINTS),
    countingRule: row?.countingRule ?? "all",
    bestNCount: s(row?.bestNCount),
    tiebreaker1: s(tb[0]),
    tiebreaker2: s(tb[1]),
    tiebreaker3: s(tb[2]),
    tiebreaker4: s(tb[3]),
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
    pointsMultiplier: formatMultiplier(row?.pointsMultiplier ?? 100),
  };
}
