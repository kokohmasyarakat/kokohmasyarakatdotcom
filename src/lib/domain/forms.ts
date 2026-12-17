import { z } from "zod";
import { parseFaqText, pairFaq } from "@/lib/content";
import { CONTENT_KINDS, CONTENT_STATUSES, SERIES_STATUSES, SPONSOR_LEVELS, TIEBREAKERS, type BonusPoints, type Tiebreaker } from "@/db/schema";
import { SLUG_RE, slugify } from "./slug";
import { parseWibLocal } from "./wib";

// Admin forms post plain FormData to server actions. These schemas turn the strings into typed
// values; every error message is a translation key under admin.errors.

export type FieldErrors = Record<string, string>;
export type FormState = { ok: boolean; errors: FieldErrors; values?: Record<string, string> } | null;

const str = (fd: FormData, key: string) => {
  const v = fd.get(key);
  return typeof v === "string" ? v.trim() : "";
};

const optionalText = (max: number) =>
  z.string().max(max, "tooLong").transform((v) => (v === "" ? null : v));

const optionalInt = (min: number, max: number) =>
  z
    .string()
    .transform((v) => v.replace(/[\s.]|^rp/gi, ""))
    .refine((v) => v === "" || /^\d+$/.test(v), "number")
    .transform((v) => (v === "" ? null : Number(v)))
    .refine((v) => v === null || (v >= min && v <= max), "range");

const slugField = z.string().refine((v) => v === "" || SLUG_RE.test(v), "slug");

export function formValues(fd: FormData) {
  const values: Record<string, string> = {};
  for (const [k, v] of fd.entries()) if (typeof v === "string" && !k.startsWith("$")) values[k] = v;
  return values;
}

export function toFieldErrors(error: z.ZodError): FieldErrors {
  const errors: FieldErrors = {};
  for (const issue of error.issues) {
    const key = String(issue.path[0] ?? "form");
    if (!errors[key]) errors[key] = issue.message.startsWith("Invalid") || issue.message.includes(" ") ? "invalid" : issue.message;
  }
  return errors;
}

// ---------------------------------------------------------------------------- series

const seriesSchema = z
  .object({
    name: z.string().min(2, "required").max(120, "tooLong"),
    slug: slugField,
    description: optionalText(5000),
    // "2026", "2026/2027" or "2026-27": a season may span two years.
    season: z
      .string()
      .max(20, "tooLong")
      .refine((v) => v === "" || /^(20\d\d)(\s*[/–-]\s*(20)?\d\d)?$/.test(v), "season")
      .transform((v) => (v === "" ? null : v.replace(/\s+/g, ""))),
    status: z.enum(SERIES_STATUSES, "invalid"),
    // X: only each player's X best tournaments count toward the series total.
    bestNCount: optionalInt(1, 100).refine((v) => v !== null, "required"),
    tiebreakers: z.array(z.string()),
  })
  .transform((v, ctx) => {
    const chosen = v.tiebreakers.filter(Boolean);
    if (chosen.some((t) => !TIEBREAKERS.includes(t as Tiebreaker)) || new Set(chosen).size !== chosen.length) {
      ctx.addIssue({ code: "custom", path: ["tiebreakers"], message: "tiebreakers" });
      return z.NEVER;
    }
    return {
      name: v.name,
      slug: v.slug || slugify(v.name),
      description: v.description,
      season: v.season,
      seasonYear: v.season ? Number(v.season.slice(0, 4)) : null,
      status: v.status,
      countingRule: "best_n" as const,
      bestNCount: v.bestNCount,
      tiebreakers: chosen as Tiebreaker[],
    };
  });

export type SeriesInput = z.output<typeof seriesSchema>;

export function parseSeriesForm(fd: FormData) {
  return seriesSchema.safeParse({
    name: str(fd, "name"),
    slug: str(fd, "slug").toLowerCase(),
    description: str(fd, "description"),
    season: str(fd, "season"),
    status: str(fd, "status") || "draft",
    bestNCount: str(fd, "bestNCount"),
    tiebreakers: [1, 2].map((i) => str(fd, `tiebreaker${i}`)),
  });
}

// ---------------------------------------------------------------------------- tournaments

const wibField = (required: boolean) =>
  z
    .string()
    .refine((v) => (v === "" ? !required : parseWibLocal(v) !== null), required ? "requiredDate" : "date")
    .transform((v) => (v === "" ? null : parseWibLocal(v)));

export const BONUS_KEYS = ["champion", "runnerUp", "top4", "top8", "top16"] as const satisfies readonly (keyof BonusPoints)[];
const bonusField = optionalInt(0, 100000).refine((v) => v !== null, "required").transform((v) => v as number);

const tournamentSchema = z
  .object({
    seriesId: z.string().transform((v) => (v === "" ? null : v)),
    name: z.string().min(2, "required").max(120, "tooLong"),
    slug: slugField,
    description: optionalText(20000),
    startsAt: wibField(true),
    endsAt: wibField(false),
    isOnline: z.boolean(),
    venueName: optionalText(200),
    venueAddress: optionalText(500),
    venueMapUrl: z
      .string()
      .refine((v) => v === "" || (/^https:\/\//.test(v) && URL.canParse(v)), "url")
      .transform((v) => (v === "" ? null : v)),
    format: optionalText(120),
    rules: optionalText(20000),
    capacity: optionalInt(1, 100000),
    waitlistEnabled: z.boolean(),
    registrationOpensAt: wibField(false),
    registrationClosesAt: wibField(false),
    requiresApproval: z.boolean(),
    entryFeeAmount: optionalInt(0, 1_000_000_000),
    entryFeeNotes: optionalText(2000),
    bonus_champion: bonusField,
    bonus_runnerUp: bonusField,
    bonus_top4: bonusField,
    bonus_top8: bonusField,
    bonus_top16: bonusField,
  })
  .superRefine((v, ctx) => {
    if (v.startsAt && v.endsAt && v.endsAt < v.startsAt)
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "endsBeforeStart" });
    if (v.registrationOpensAt && v.registrationClosesAt && v.registrationClosesAt <= v.registrationOpensAt)
      ctx.addIssue({ code: "custom", path: ["registrationClosesAt"], message: "closesBeforeOpens" });
    if (v.startsAt && v.registrationClosesAt && v.registrationClosesAt > v.startsAt)
      ctx.addIssue({ code: "custom", path: ["registrationClosesAt"], message: "closesAfterStart" });
  })
  .transform(({ bonus_champion, bonus_runnerUp, bonus_top4, bonus_top8, bonus_top16, ...v }) => ({
    ...v,
    startsAt: v.startsAt as Date,
    slug: v.slug || slugify(v.name),
    bonusPoints: { champion: bonus_champion, runnerUp: bonus_runnerUp, top4: bonus_top4, top8: bonus_top8, top16: bonus_top16 } satisfies BonusPoints,
  }));

export type TournamentInput = z.output<typeof tournamentSchema>;

export function parseTournamentForm(fd: FormData) {
  return tournamentSchema.safeParse({
    seriesId: str(fd, "seriesId"),
    name: str(fd, "name"),
    slug: str(fd, "slug").toLowerCase(),
    description: str(fd, "description"),
    startsAt: str(fd, "startsAt"),
    endsAt: str(fd, "endsAt"),
    isOnline: fd.get("isOnline") === "on",
    venueName: str(fd, "venueName"),
    venueAddress: str(fd, "venueAddress"),
    venueMapUrl: str(fd, "venueMapUrl"),
    format: str(fd, "format"),
    rules: str(fd, "rules"),
    capacity: str(fd, "capacity"),
    waitlistEnabled: fd.get("waitlistEnabled") === "on",
    registrationOpensAt: str(fd, "registrationOpensAt"),
    registrationClosesAt: str(fd, "registrationClosesAt"),
    requiresApproval: fd.get("requiresApproval") === "on",
    entryFeeAmount: str(fd, "entryFeeAmount"),
    entryFeeNotes: str(fd, "entryFeeNotes"),
    ...Object.fromEntries(BONUS_KEYS.map((k) => [`bonus_${k}`, str(fd, `bonus_${k}`)])),
  });
}

const sponsorSchema = z.object({
  name: z.string().min(1, "required").max(80, "tooLong"),
  // "marvel.co.id" is accepted as https://marvel.co.id: nobody should have to type the scheme.
  websiteUrl: z
    .string()
    .transform((v) => (v === "" || /^https?:\/\//i.test(v) ? v : `https://${v}`))
    .refine((v) => v === "" || (URL.canParse(v) && /\.[a-z]{2,}/i.test(new URL(v).hostname)), "url")
    .transform((v) => (v === "" ? null : v)),
  level: z.enum(SPONSOR_LEVELS, "invalid"),
  weight: optionalInt(1, 5).transform((v) => v ?? 2),
  sortOrder: optionalInt(0, 999).transform((v) => v ?? 0),
  active: z.boolean(),
});

export type SponsorInput = z.output<typeof sponsorSchema>;

export function parseSponsorForm(fd: FormData) {
  return sponsorSchema.safeParse({
    name: str(fd, "name"),
    websiteUrl: str(fd, "websiteUrl"),
    level: str(fd, "level") || "sponsor",
    weight: str(fd, "weight"),
    sortOrder: str(fd, "sortOrder"),
    active: fd.get("active") === "on",
  });
}

// ---------------------------------------------------------------------------- content pages

const seoText = (max: number) => z.string().max(max, "tooLong").transform((v) => (v === "" ? null : v));

const contentSchema = z.object({
  slug: z.string().min(1, "required").max(80, "tooLong").refine((v) => SLUG_RE.test(v), "slug"),
  kind: z.enum(CONTENT_KINDS, "invalid"),
  status: z.enum(CONTENT_STATUSES, "invalid"),
  titleEn: z.string().min(2, "required").max(150, "tooLong"),
  titleId: z.string().max(150, "tooLong"),
  bodyEn: z.string().max(50_000, "tooLong"),
  bodyId: z.string().max(50_000, "tooLong"),
  seoTitleEn: seoText(70),
  seoTitleId: seoText(70),
  seoDescriptionEn: seoText(170),
  seoDescriptionId: seoText(170),
  ogImageUrl: z
    .string()
    .max(500, "tooLong")
    .refine((v) => v === "" || /^(https:\/\/|\/)[^\s"<>]+$/.test(v), "url")
    .transform((v) => (v === "" ? null : v)),
  indexable: z.boolean(),
  faqEn: z.string().max(20_000, "tooLong"),
  faqId: z.string().max(20_000, "tooLong"),
});

/** The content page form. FAQ text is parsed into question and answer pairs in both languages. */
export function parseContentForm(fd: FormData) {
  const raw = (k: string) => {
    const v = fd.get(k);
    return typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "";
  };
  const r = contentSchema.safeParse({
    slug: str(fd, "slug").toLowerCase() || slugify(str(fd, "titleEn")),
    kind: str(fd, "kind") || "page",
    status: str(fd, "status") || "draft",
    titleEn: str(fd, "titleEn"),
    titleId: str(fd, "titleId"),
    bodyEn: raw("bodyEn"),
    bodyId: raw("bodyId"),
    seoTitleEn: str(fd, "seoTitleEn"),
    seoTitleId: str(fd, "seoTitleId"),
    seoDescriptionEn: str(fd, "seoDescriptionEn"),
    seoDescriptionId: str(fd, "seoDescriptionId"),
    ogImageUrl: str(fd, "ogImageUrl"),
    indexable: fd.get("indexable") === "on",
    faqEn: raw("faqEn"),
    faqId: raw("faqId"),
  });
  if (!r.success) return { success: false as const, errors: toFieldErrors(r.error) };
  const en = parseFaqText(r.data.faqEn);
  const id = parseFaqText(r.data.faqId);
  if (!en) return { success: false as const, errors: { faqEn: "faq" } };
  if (!id) return { success: false as const, errors: { faqId: "faq" } };
  const faq = pairFaq(en, id);
  if (!faq) return { success: false as const, errors: { faqId: "faqCount" } };
  const { faqEn: _e, faqId: _i, ...data } = r.data;
  return { success: true as const, data: { ...data, faq } };
}
