import "server-only";
import { and, asc, desc, eq, gte, inArray, isNotNull, isNull, lt, ne, notInArray, or, sql } from "drizzle-orm";
import { cache } from "react";
import { createDb, type Db } from "@/db";
import { registrations, results, series, sponsors, tournaments, users } from "@/db/schema";
import { getEnv } from "@/lib/env";

export const getDb = cache(async (): Promise<Db> => createDb((await getEnv()).DB));

/** Confirmed entries for a tournament row, as a correlated subquery. */
export const confirmedCountSql = sql<number>`(select count(*) from ${registrations} where ${registrations.tournamentId} = ${tournaments.id} and ${registrations.status} = 'confirmed')`;

const listColumns = {
  id: tournaments.id,
  name: tournaments.name,
  slug: tournaments.slug,
  status: tournaments.status,
  startsAt: tournaments.startsAt,
  isOnline: tournaments.isOnline,
  venueName: tournaments.venueName,
  format: tournaments.format,
  capacity: tournaments.capacity,
  entryFeeAmount: tournaments.entryFeeAmount,
  registrationClosesAt: tournaments.registrationClosesAt,
  resultsPublishedAt: tournaments.resultsPublishedAt,
  coverImageUrl: tournaments.coverImageUrl,
  seriesName: series.name,
  seriesSlug: series.slug,
  confirmed: confirmedCountSql,
};
export type TournamentListItem = Awaited<ReturnType<typeof listPublicTournaments>>[number];

export const TOURNAMENT_FILTERS = ["upcoming", "open", "past"] as const;
export type TournamentFilter = (typeof TOURNAMENT_FILTERS)[number];

/** Public list: never drafts. Upcoming and open are soonest first, past is newest first. */
export async function listPublicTournaments(opts: { filter: TournamentFilter; seriesId?: string; limit?: number }) {
  const db = await getDb();
  const now = new Date();
  const where = [ne(tournaments.status, "draft")];
  if (opts.seriesId) where.push(eq(tournaments.seriesId, opts.seriesId));
  if (opts.filter === "open") where.push(eq(tournaments.status, "registration_open"));
  if (opts.filter === "upcoming")
    where.push(gte(tournaments.startsAt, now), notInArray(tournaments.status, ["completed", "cancelled"]));
  if (opts.filter === "past")
    where.push(or(lt(tournaments.startsAt, now), inArray(tournaments.status, ["completed"]))!);
  return db
    .select(listColumns)
    .from(tournaments)
    .leftJoin(series, eq(series.id, tournaments.seriesId))
    .where(and(...where))
    .orderBy(opts.filter === "past" ? desc(tournaments.startsAt) : asc(tournaments.startsAt))
    .limit(opts.limit ?? 100);
}

export async function getTournamentBySlug(slug: string) {
  const db = await getDb();
  return db
    .select({ t: tournaments, seriesName: series.name, seriesSlug: series.slug, confirmed: confirmedCountSql })
    .from(tournaments)
    .leftJoin(series, eq(series.id, tournaments.seriesId))
    .where(eq(tournaments.slug, slug))
    .get();
}

/** Public entrant list: display names only, never email, phone or notes. */
export async function confirmedEntrants(tournamentId: string) {
  const db = await getDb();
  return db
    .select({ displayName: users.displayName, image: users.image, city: users.city })
    .from(registrations)
    .innerJoin(users, eq(users.id, registrations.userId))
    .where(and(eq(registrations.tournamentId, tournamentId), eq(registrations.status, "confirmed"), isNull(users.deletedAt)))
    .orderBy(asc(registrations.createdAt));
}

/** Results of one tournament, ordered by place. Only call when results are published. */
export async function tournamentResults(tournamentId: string) {
  const db = await getDb();
  return db
    .select({
      place: results.place,
      placement: results.placement,
      displayName: users.displayName,
      wins: results.wins,
      losses: results.losses,
      noShowLosses: results.noShowLosses,
      score: results.score,
      pointsAwarded: results.pointsAwarded,
      deleted: sql<boolean>`${users.deletedAt} is not null`,
    })
    .from(results)
    .innerJoin(users, eq(users.id, results.userId))
    .where(eq(results.tournamentId, tournamentId))
    .orderBy(asc(results.place), desc(results.pointsAwarded), asc(users.displayName));
}

export async function getSeriesBySlug(slug: string) {
  const db = await getDb();
  return db.select().from(series).where(eq(series.slug, slug)).get();
}

export async function listPublicSeries() {
  const db = await getDb();
  return db
    .select({ id: series.id, name: series.name, slug: series.slug, status: series.status, updatedAt: series.updatedAt })
    .from(series)
    .where(ne(series.status, "draft"))
    .orderBy(desc(series.seasonYear), asc(series.name));
}

/** All tournaments of a series for its public page, in date order. */
export async function seriesTournaments(seriesId: string) {
  const db = await getDb();
  return db
    .select(listColumns)
    .from(tournaments)
    .leftJoin(series, eq(series.id, tournaments.seriesId))
    .where(and(eq(tournaments.seriesId, seriesId), ne(tournaments.status, "draft")))
    .orderBy(asc(tournaments.startsAt));
}

/** The most recent tournaments with published results, for the home page. */
export async function latestResultTournaments(limit = 3) {
  const db = await getDb();
  return db
    .select(listColumns)
    .from(tournaments)
    .leftJoin(series, eq(series.id, tournaments.seriesId))
    .where(and(isNotNull(tournaments.resultsPublishedAt), ne(tournaments.status, "draft")))
    .orderBy(desc(tournaments.resultsPublishedAt))
    .limit(limit);
}

/** Top three of a tournament, for result cards. */
export async function podium(tournamentId: string) {
  const db = await getDb();
  return db
    .select({ place: results.place, displayName: users.displayName, points: results.pointsAwarded, deleted: sql<boolean>`${users.deletedAt} is not null` })
    .from(results)
    .innerJoin(users, eq(users.id, results.userId))
    .where(and(eq(results.tournamentId, tournamentId), sql`${results.place} <= 3`))
    .orderBy(asc(results.place), desc(results.pointsAwarded))
    .limit(4);
}

/** The signed-in player's entry for one tournament, with their live waitlist place. */
export async function myEntry(tournamentId: string, userId: string) {
  const db = await getDb();
  return db
    .select({
      id: registrations.id,
      status: registrations.status,
      paymentStatus: registrations.paymentStatus,
      playerNote: registrations.playerNote,
      waitlistRank: sql<number | null>`case when ${registrations.status} = 'waitlisted' then (select count(*) + 1 from ${registrations} w where w.tournament_id = ${registrations.tournamentId} and w.status = 'waitlisted' and w.waitlist_position < ${registrations.waitlistPosition}) end`,
    })
    .from(registrations)
    .where(and(eq(registrations.tournamentId, tournamentId), eq(registrations.userId, userId)))
    .get();
}

/** All of a player's entries, for "My tournaments". */
export async function myEntries(userId: string) {
  const db = await getDb();
  return db
    .select({
      ...listColumns,
      entryStatus: registrations.status,
      paymentStatus: registrations.paymentStatus,
      checkedInAt: registrations.checkedInAt,
      waitlistRank: sql<number | null>`case when ${registrations.status} = 'waitlisted' then (select count(*) + 1 from ${registrations} w where w.tournament_id = ${registrations.tournamentId} and w.status = 'waitlisted' and w.waitlist_position < ${registrations.waitlistPosition}) end`,
    })
    .from(registrations)
    .innerJoin(tournaments, eq(tournaments.id, registrations.tournamentId))
    .leftJoin(series, eq(series.id, tournaments.seriesId))
    .where(eq(registrations.userId, userId))
    .orderBy(desc(tournaments.startsAt));
}

/** Every entry of a tournament for the admin entries table and the CSV export, waitlist in order. */
export async function adminEntries(tournamentId: string) {
  const db = await getDb();
  return db
    .select({
      id: registrations.id,
      status: registrations.status,
      paymentStatus: registrations.paymentStatus,
      seed: registrations.seed,
      playerNote: registrations.playerNote,
      adminNote: registrations.adminNote,
      checkedInAt: registrations.checkedInAt,
      waitlistPosition: registrations.waitlistPosition,
      createdAt: registrations.createdAt,
      userId: users.id,
      name: users.name,
      displayName: users.displayName,
      email: users.email,
      phone: users.phone,
      city: users.city,
    })
    .from(registrations)
    .innerJoin(users, eq(users.id, registrations.userId))
    .where(eq(registrations.tournamentId, tournamentId))
    .orderBy(sql`case ${registrations.status} when 'confirmed' then 0 when 'pending' then 1 when 'waitlisted' then 2 else 3 end`, asc(registrations.waitlistPosition), asc(registrations.createdAt));
}

/** A public player by display name (any capitals). Anonymised players have no page. */
export async function getPlayer(displayName: string) {
  const db = await getDb();
  return db
    .select({ id: users.id, displayName: users.displayName, image: users.image, city: users.city, createdAt: users.createdAt })
    .from(users)
    .where(and(sql`lower(${users.displayName}) = lower(${displayName})`, sql`${users.deletedAt} is null`))
    .get();
}

/** A player's published results, newest first, with the series they count for. */
export async function playerHistory(userId: string) {
  const db = await getDb();
  return db
    .select({
      tournamentId: tournaments.id,
      name: tournaments.name,
      slug: tournaments.slug,
      startsAt: tournaments.startsAt,
      seriesId: series.id,
      seriesName: series.name,
      seriesSlug: series.slug,
      seriesStatus: series.status,
      place: results.place,
      placement: results.placement,
      wins: results.wins,
      losses: results.losses,
      noShowLosses: results.noShowLosses,
      pointsAwarded: results.pointsAwarded,
      field: sql<number>`(select count(*) from ${results} f where f.tournament_id = ${results.tournamentId})`,
    })
    .from(results)
    .innerJoin(tournaments, eq(tournaments.id, results.tournamentId))
    .leftJoin(series, eq(series.id, tournaments.seriesId))
    .where(and(eq(results.userId, userId), isNotNull(tournaments.resultsPublishedAt), ne(tournaments.status, "cancelled")))
    .orderBy(desc(tournaments.startsAt));
}

/** Sponsors shown on the home page, in the admin's order. */
export async function activeSponsors() {
  const db = await getDb();
  return db
    .select({ id: sponsors.id, name: sponsors.name, websiteUrl: sponsors.websiteUrl, logoUrl: sponsors.logoUrl, level: sponsors.level, weight: sponsors.weight })
    .from(sponsors)
    .where(eq(sponsors.active, true))
    .orderBy(desc(sponsors.weight), asc(sponsors.sortOrder), asc(sponsors.name));
}
