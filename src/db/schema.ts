import { sql } from "drizzle-orm";
import {
  check,
  foreignKey,
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";
import type { TopCut } from "@/lib/tournament/top-cut";
import type { BestOf, MatchResult } from "@/lib/tournament/swiss";

// Conventions (see BRIEF section 4):
// - ids are text UUIDs, timestamps are integer Unix milliseconds (UTC), booleans are integers,
//   JSON is text validated with Zod, enums are text with a CHECK constraint.
// - users/sessions/accounts/verifications are the Better Auth tables (plural names,
//   `usePlural: true` in the adapter), extended with the brief's user fields.

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date());
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date())
    .$onUpdateFn(() => new Date());

const inList = (column: string, values: readonly string[]) =>
  sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(", ")})`);

export const USER_ROLES = ["player", "admin"] as const;
export type UserRole = (typeof USER_ROLES)[number];

export const users = sqliteTable(
  "users",
  {
    id: id(),
    name: text("name").notNull(),
    email: text("email").notNull().unique(),
    emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
    image: text("image"),
    displayName: text("display_name").notNull(),
    phone: text("phone"),
    city: text("city"),
    role: text("role").$type<UserRole>().notNull().default("player"),
    banned: integer("banned", { mode: "boolean" }).notNull().default(false),
    banReason: text("ban_reason"),
    banExpires: integer("ban_expires", { mode: "timestamp_ms" }),
    deletedAt: integer("deleted_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("users_display_name_lower_idx").on(sql`lower(${t.displayName})`),
    index("users_role_idx").on(t.role),
    check("users_role_check", inList("role", USER_ROLES)),
  ],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: id(),
    token: text("token").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    impersonatedBy: text("impersonated_by"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sessions_user_id_idx").on(t.userId)],
);

export const accounts = sqliteTable(
  "accounts",
  {
    id: id(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("accounts_user_id_idx").on(t.userId)],
);

export const verifications = sqliteTable(
  "verifications",
  {
    id: id(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

// ---------------------------------------------------------------------------
// Tournament domain (tables created in phase 1, features arrive in phases 2 to 4)
// ---------------------------------------------------------------------------

export const SERIES_STATUSES = ["draft", "active", "completed", "archived"] as const;
export const COUNTING_RULES = ["all", "best_n"] as const;
/** "most_wins" means most 1st places. Older series may still store retired tiebreakers; they are ignored. */
export const TIEBREAKERS = ["most_wins", "best_single_finish"] as const;
export type Tiebreaker = (typeof TIEBREAKERS)[number];
export type PointsTableRow = { place: number; points: number };
/** Bonus points by placement, set on each tournament: 1st, 2nd, 3rd-4th, 5th-8th, 9th-16th. */
export type BonusPoints = { champion: number; runnerUp: number; top4: number; top8: number; top16: number };
export const DEFAULT_BONUS_POINTS: BonusPoints = { champion: 150, runnerUp: 80, top4: 40, top8: 15, top16: 0 };
/** The placement an admin picks for a result; "none" earns no placement bonus. */
export const PLACEMENTS = ["champion", "runnerUp", "top4", "top8", "top16", "none"] as const;
export type Placement = (typeof PLACEMENTS)[number];

export const series = sqliteTable(
  "series",
  {
    id: id(),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description"),
    seasonYear: integer("season_year"),
    /** Free text such as "2026" or "2026/2027"; seasonYear keeps its first year for sorting. */
    season: text("season"),
    status: text("status").$type<(typeof SERIES_STATUSES)[number]>().notNull().default("draft"),
    // Retired by the revised scoring (bonus points now live on each tournament); kept so old rows load.
    pointsTable: text("points_table", { mode: "json" }).$type<PointsTableRow[]>().notNull().$defaultFn(() => []),
    participationPoints: integer("participation_points").notNull().default(0),
    countingRule: text("counting_rule")
      .$type<(typeof COUNTING_RULES)[number]>()
      .notNull()
      .default("all"),
    bestNCount: integer("best_n_count"),
    tiebreakers: text("tiebreakers", { mode: "json" })
      .$type<Tiebreaker[]>()
      .notNull()
      .$defaultFn(() => [...TIEBREAKERS]),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("series_status_idx").on(t.status),
    check("series_status_check", inList("status", SERIES_STATUSES)),
    check("series_counting_rule_check", inList("counting_rule", COUNTING_RULES)),
    check(
      "series_best_n_check",
      sql`(counting_rule = 'all') or (best_n_count is not null and best_n_count > 0)`,
    ),
  ],
);

export const TOURNAMENT_STATUSES = [
  "draft",
  "published",
  "registration_open",
  "registration_closed",
  "in_progress",
  "completed",
  "cancelled",
] as const;

export const tournaments = sqliteTable(
  "tournaments",
  {
    id: id(),
    seriesId: text("series_id").references(() => series.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    slug: text("slug").notNull().unique(),
    description: text("description"),
    startsAt: integer("starts_at", { mode: "timestamp_ms" }).notNull(),
    endsAt: integer("ends_at", { mode: "timestamp_ms" }),
    isOnline: integer("is_online", { mode: "boolean" }).notNull().default(false),
    venueName: text("venue_name"),
    venueAddress: text("venue_address"),
    venueMapUrl: text("venue_map_url"),
    format: text("format"),
    rules: text("rules"),
    capacity: integer("capacity"),
    waitlistEnabled: integer("waitlist_enabled", { mode: "boolean" }).notNull().default(true),
    registrationOpensAt: integer("registration_opens_at", { mode: "timestamp_ms" }),
    registrationClosesAt: integer("registration_closes_at", { mode: "timestamp_ms" }),
    requiresApproval: integer("requires_approval", { mode: "boolean" }).notNull().default(false),
    entryFeeAmount: integer("entry_fee_amount"),
    entryFeeNotes: text("entry_fee_notes"),
    // Retired by the revised scoring; kept because SQLite cannot drop a column with a check.
    pointsMultiplier: integer("points_multiplier").notNull().default(100),
    bonusPoints: text("bonus_points", { mode: "json" }).$type<BonusPoints>().notNull().default(DEFAULT_BONUS_POINTS),
    status: text("status")
      .$type<(typeof TOURNAMENT_STATUSES)[number]>()
      .notNull()
      .default("draft"),
    resultsPublishedAt: integer("results_published_at", { mode: "timestamp_ms" }),
    reminderSentAt: integer("reminder_sent_at", { mode: "timestamp_ms" }),
    coverImageUrl: text("cover_image_url"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("tournaments_series_id_idx").on(t.seriesId),
    index("tournaments_status_idx").on(t.status),
    index("tournaments_starts_at_idx").on(t.startsAt),
    check("tournaments_status_check", inList("status", TOURNAMENT_STATUSES)),
    check("tournaments_capacity_check", sql`capacity is null or capacity > 0`),
    check("tournaments_multiplier_check", sql`points_multiplier > 0`),
    check("tournaments_fee_check", sql`entry_fee_amount is null or entry_fee_amount >= 0`),
  ],
);

export const REGISTRATION_STATUSES = [
  "pending",
  "confirmed",
  "waitlisted",
  "withdrawn",
  "rejected",
  "no_show",
] as const;
export const PAYMENT_STATUSES = ["not_required", "unpaid", "paid", "refunded"] as const;

export const registrations = sqliteTable(
  "registrations",
  {
    id: id(),
    tournamentId: text("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    // Users are anonymised, never deleted, so entries survive account deletion.
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    status: text("status").$type<(typeof REGISTRATION_STATUSES)[number]>().notNull(),
    waitlistPosition: integer("waitlist_position"),
    paymentStatus: text("payment_status")
      .$type<(typeof PAYMENT_STATUSES)[number]>()
      .notNull()
      .default("not_required"),
    seed: integer("seed"),
    playerNote: text("player_note"),
    adminNote: text("admin_note"),
    checkedInAt: integer("checked_in_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("registrations_tournament_user_idx").on(t.tournamentId, t.userId),
    index("registrations_user_id_idx").on(t.userId),
    index("registrations_status_idx").on(t.tournamentId, t.status),
    check("registrations_status_check", inList("status", REGISTRATION_STATUSES)),
    check("registrations_payment_check", inList("payment_status", PAYMENT_STATUSES)),
  ],
);

export const results = sqliteTable(
  "results",
  {
    id: id(),
    tournamentId: text("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    place: integer("place").notNull(),
    wins: integer("wins"),
    losses: integer("losses"),
    draws: integer("draws"),
    placement: text("placement").$type<Placement>(),
    noShowLosses: integer("no_show_losses"),
    score: real("score"),
    pointsAwarded: integer("points_awarded"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("results_tournament_user_idx").on(t.tournamentId, t.userId),
    index("results_user_id_idx").on(t.userId),
    check("results_place_check", sql`place > 0`),
  ],
);

// ---------------------------------------------------------------------------
// Live events (docs/live-tournament-plan.md). A tournament has a live_events row only when it is run
// live. Everything below goes with it, and nothing here is read by the results or the leaderboard.
// ---------------------------------------------------------------------------

export const LIVE_STAGES = ["swiss", "top_cut", "locked"] as const;
export const ROUND_STAGES = ["swiss", "top_cut"] as const;
export type RoundStage = (typeof ROUND_STAGES)[number];
export const ROUND_STATUSES = ["draft", "published"] as const;
/** Pairing without rematches is instant up to here (see src/lib/tournament/swiss.ts). */
export const MAX_SWISS_ROUNDS = 10;

export const liveEvents = sqliteTable(
  "live_events",
  {
    tournamentId: text("tournament_id")
      .primaryKey()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    bestOf: integer("best_of").$type<BestOf>().notNull(),
    rounds: integer("rounds").notNull(),
    topCut: integer("top_cut").$type<TopCut>().notNull(),
    thirdPlaceMatch: integer("third_place_match", { mode: "boolean" }).notNull().default(false),
    /** The seed of the round 1 draw and of the last tiebreaker. */
    seed: text("seed").notNull(),
    stage: text("stage").$type<(typeof LIVE_STAGES)[number]>().notNull().default("swiss"),
    /** Goes up by one with every change. A change based on an old version sets -1, which the check refuses. */
    version: integer("version").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  () => [
    check("live_events_version_check", sql`version >= 0`),
    check("live_events_best_of_check", sql`best_of in (1, 3)`),
    check("live_events_rounds_check", sql.raw(`rounds between 1 and ${MAX_SWISS_ROUNDS}`)),
    check("live_events_top_cut_check", sql`top_cut in (0, 2, 4, 8)`),
    check("live_events_stage_check", inList("stage", LIVE_STAGES)),
  ],
);

export const livePlayers = sqliteTable(
  "live_players",
  {
    tournamentId: text("tournament_id")
      .notNull()
      .references(() => liveEvents.tournamentId, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    dropped: integer("dropped", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.tournamentId, t.userId] }), index("live_players_user_id_idx").on(t.userId)],
);

export const liveRounds = sqliteTable(
  "live_rounds",
  {
    tournamentId: text("tournament_id")
      .notNull()
      .references(() => liveEvents.tournamentId, { onDelete: "cascade" }),
    stage: text("stage").$type<RoundStage>().notNull(),
    round: integer("round").notNull(),
    /** Only published rounds are shown to players. */
    status: text("status").$type<(typeof ROUND_STATUSES)[number]>().notNull().default("draft"),
    /** Which draw this is; regenerating the round makes the next one. */
    attempt: integer("attempt").notNull().default(1),
    /** When the round timer runs out; empty while it is not running. */
    endsAt: integer("ends_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
  },
  (t) => [
    // Also what makes a second "create round 3" impossible.
    primaryKey({ columns: [t.tournamentId, t.stage, t.round] }),
    check("live_rounds_stage_check", inList("stage", ROUND_STAGES)),
    check("live_rounds_status_check", inList("status", ROUND_STATUSES)),
  ],
);

export const liveMatches = sqliteTable(
  "live_matches",
  {
    id: id(),
    tournamentId: text("tournament_id").notNull(),
    stage: text("stage").$type<RoundStage>().notNull(),
    round: integer("round").notNull(),
    /** Empty for a bye or a missed round, like player_b. */
    tableNo: integer("table_no"),
    playerA: text("player_a")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    playerB: text("player_b").references(() => users.id, { onDelete: "restrict" }),
    /** Empty until entered; checked with isValidResult before it is written. */
    result: text("result", { mode: "json" }).$type<MatchResult>(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    foreignKey({
      name: "live_matches_round_fk",
      columns: [t.tournamentId, t.stage, t.round],
      foreignColumns: [liveRounds.tournamentId, liveRounds.stage, liveRounds.round],
    }).onDelete("cascade"),
    uniqueIndex("live_matches_player_a_idx").on(t.tournamentId, t.stage, t.round, t.playerA),
    uniqueIndex("live_matches_player_b_idx").on(t.tournamentId, t.stage, t.round, t.playerB),
    uniqueIndex("live_matches_table_idx").on(t.tournamentId, t.stage, t.round, t.tableNo),
    index("live_matches_a_user_idx").on(t.playerA),
    index("live_matches_b_user_idx").on(t.playerB),
  ],
);

/** The accounts a master admin lets run one tournament (its TOs). It gives no access to /admin. */
export const liveStaff = sqliteTable(
  "live_staff",
  {
    tournamentId: text("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [primaryKey({ columns: [t.tournamentId, t.userId] }), index("live_staff_user_id_idx").on(t.userId)],
);

export const auditLog = sqliteTable(
  "audit_log",
  {
    id: id(),
    actorUserId: text("actor_user_id").references(() => users.id, { onDelete: "set null" }),
    action: text("action").notNull(),
    entityType: text("entity_type").notNull(),
    entityId: text("entity_id").notNull(),
    before: text("before", { mode: "json" }),
    after: text("after", { mode: "json" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("audit_log_actor_idx").on(t.actorUserId),
    index("audit_log_entity_idx").on(t.entityType, t.entityId),
    index("audit_log_created_at_idx").on(t.createdAt),
  ],
);

/** Sponsor levels, most prominent first. Partners (such as TCG publishers) are listed apart. */
export const SPONSOR_LEVELS = ["title", "gold", "silver", "sponsor", "partner"] as const;
export type SponsorLevel = (typeof SPONSOR_LEVELS)[number];

// Sponsors shown on the home page; managed by admins. Logos live in R2 under sponsors/<id>/.
export const sponsors = sqliteTable(
  "sponsors",
  {
    id: id(),
    name: text("name").notNull(),
    websiteUrl: text("website_url"),
    logoUrl: text("logo_url"),
    sortOrder: integer("sort_order").notNull().default(0),
    level: text("level").$type<SponsorLevel>().notNull().default("sponsor"),
    /** 1 (smallest) to 5 (largest): how big the logo is shown. */
    weight: integer("weight").notNull().default(2),
    active: integer("active", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sponsors_active_sort_idx").on(t.active, t.sortOrder)],
);

// Admin edits of site text (home hero, about, rules, privacy, terms). A row overrides the
// message of the same key in messages/<locale>.json; no row means the default text.
export const siteTexts = sqliteTable(
  "site_texts",
  {
    locale: text("locale").notNull(),
    key: text("key").notNull(),
    value: text("value").notNull(),
    updatedAt: updatedAt(),
  },
  (t) => [primaryKey({ columns: [t.locale, t.key] })],
);

// ---------------------------------------------------------------------------
// Admin dashboard: content pages, first-party analytics, consent and settings
// ---------------------------------------------------------------------------

export const CONTENT_KINDS = ["page", "post"] as const;
export const CONTENT_STATUSES = ["draft", "published"] as const;
export type FaqItem = { qEn: string; aEn: string; qId: string; aId: string };

/**
 * Pages (privacy, terms, rules, about, faq) and news or recap posts, in English and Indonesian.
 * A published page replaces the default text of the route with the same slug.
 */
export const contentPages = sqliteTable(
  "content_pages",
  {
    id: id(),
    slug: text("slug").notNull().unique(),
    kind: text("kind").$type<(typeof CONTENT_KINDS)[number]>().notNull().default("page"),
    status: text("status").$type<(typeof CONTENT_STATUSES)[number]>().notNull().default("draft"),
    titleEn: text("title_en").notNull(),
    titleId: text("title_id").notNull(),
    bodyEn: text("body_en").notNull().default(""),
    bodyId: text("body_id").notNull().default(""),
    seoTitleEn: text("seo_title_en"),
    seoTitleId: text("seo_title_id"),
    seoDescriptionEn: text("seo_description_en"),
    seoDescriptionId: text("seo_description_id"),
    ogImageUrl: text("og_image_url"),
    indexable: integer("indexable", { mode: "boolean" }).notNull().default(true),
    faq: text("faq", { mode: "json" }).$type<FaqItem[]>().notNull().$defaultFn(() => []),
    publishedAt: integer("published_at", { mode: "timestamp_ms" }),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("content_pages_kind_status_idx").on(t.kind, t.status, t.publishedAt),
    check("content_pages_kind_check", inList("kind", CONTENT_KINDS)),
    check("content_pages_status_check", inList("status", CONTENT_STATUSES)),
  ],
);

export const DEVICES = ["mobile", "tablet", "desktop"] as const;

/**
 * One row per page view. Without consent `visitorKey` and `sessionKey` hold the same salted daily
 * hash (the salt is deleted after two days), and `visitorId`, `userId` stay empty. With analytics
 * consent they hold the first-party visitor and session ids. Raw IP addresses are never stored.
 */
export const analyticsEvents = sqliteTable(
  "analytics_events",
  {
    id: id(),
    ts: integer("ts", { mode: "timestamp_ms" }).notNull(),
    type: text("type").notNull().default("pageview"),
    path: text("path").notNull(),
    referrerHost: text("referrer_host"),
    utmSource: text("utm_source"),
    utmMedium: text("utm_medium"),
    utmCampaign: text("utm_campaign"),
    utmContent: text("utm_content"),
    utmTerm: text("utm_term"),
    device: text("device").$type<(typeof DEVICES)[number]>(),
    browser: text("browser"),
    country: text("country"),
    city: text("city"),
    consented: integer("consented", { mode: "boolean" }).notNull().default(false),
    visitorKey: text("visitor_key").notNull(),
    sessionKey: text("session_key").notNull(),
    visitorId: text("visitor_id"),
    userId: text("user_id").references(() => users.id, { onDelete: "set null" }),
    isLanding: integer("is_landing", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [
    index("analytics_events_ts_idx").on(t.ts),
    index("analytics_events_path_ts_idx").on(t.path, t.ts),
    index("analytics_events_visitor_idx").on(t.visitorId),
    index("analytics_events_user_idx").on(t.userId, t.ts),
  ],
);

/** A consented first-party visitor id linked to the account that signed in on that browser. */
export const visitorLinks = sqliteTable(
  "visitor_links",
  {
    visitorId: text("visitor_id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [index("visitor_links_user_idx").on(t.userId)],
);

/** Every consent choice, newest wins. `id` is also stored in the visitor's consent cookie. */
export const consents = sqliteTable(
  "consents",
  {
    id: id(),
    consentId: text("consent_id").notNull(),
    userId: text("user_id").references(() => users.id, { onDelete: "cascade" }),
    analytics: integer("analytics", { mode: "boolean" }).notNull(),
    marketing: integer("marketing", { mode: "boolean" }).notNull(),
    version: text("version").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("consents_consent_id_idx").on(t.consentId, t.createdAt), index("consents_user_idx").on(t.userId, t.createdAt)],
);

/** Admin settings (pixel ids, Search Console, SEO keywords, last SEO check), one JSON value per key. */
export const siteSettings = sqliteTable("site_settings", {
  key: text("key").primaryKey(),
  value: text("value", { mode: "json" }).notNull(),
  updatedAt: updatedAt(),
});

// Development and test only: emails captured when EMAIL_PROVIDER=log, so e2e tests can
// read verification links. Never written in preview or production.
export const devEmailOutbox = sqliteTable("dev_email_outbox", {
  id: id(),
  to: text("to").notNull(),
  subject: text("subject").notNull(),
  html: text("html").notNull(),
  text: text("text").notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const schema = {
  users,
  sessions,
  accounts,
  verifications,
  series,
  tournaments,
  registrations,
  results,
  liveEvents,
  livePlayers,
  liveRounds,
  liveMatches,
  liveStaff,
  auditLog,
  sponsors,
  siteTexts,
  contentPages,
  analyticsEvents,
  visitorLinks,
  consents,
  siteSettings,
  devEmailOutbox,
};
