import { z } from "zod";
import { COUNTING_RULES, SERIES_STATUSES, TIEBREAKERS, type Tiebreaker } from "@/db/schema";
import { parsePointsTable } from "./points-table";
import { SLUG_RE, slugify } from "./slug";
import { parseWibLocal } from "./wib";

// Admin forms post plain FormData to server actions. These schemas turn the strings into typed
// values; every error message is a translation key under admin.errors (with an optional ":n").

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
    seasonYear: optionalInt(2000, 2100),
    status: z.enum(SERIES_STATUSES, "invalid"),
    pointsTable: z.string(),
    participationPoints: optionalInt(0, 100000).transform((v) => v ?? 0),
    countingRule: z.enum(COUNTING_RULES, "invalid"),
    bestNCount: optionalInt(1, 100),
    tiebreakers: z.array(z.string()),
  })
  .transform((v, ctx) => {
    const parsed = parsePointsTable(v.pointsTable);
    if (!parsed.ok) {
      ctx.addIssue({ code: "custom", path: ["pointsTable"], message: `pointsLine:${parsed.line}` });
      return z.NEVER;
    }
    if (v.countingRule === "best_n" && v.bestNCount === null) {
      ctx.addIssue({ code: "custom", path: ["bestNCount"], message: "required" });
      return z.NEVER;
    }
    const chosen = v.tiebreakers.filter(Boolean);
    if (chosen.some((t) => !TIEBREAKERS.includes(t as Tiebreaker)) || new Set(chosen).size !== chosen.length) {
      ctx.addIssue({ code: "custom", path: ["tiebreakers"], message: "tiebreakers" });
      return z.NEVER;
    }
    return {
      name: v.name,
      slug: v.slug || slugify(v.name),
      description: v.description,
      seasonYear: v.seasonYear,
      status: v.status,
      pointsTable: parsed.rows,
      participationPoints: v.participationPoints,
      countingRule: v.countingRule,
      bestNCount: v.countingRule === "best_n" ? v.bestNCount : null,
      tiebreakers: chosen as Tiebreaker[],
    };
  });

export type SeriesInput = z.output<typeof seriesSchema>;

export function parseSeriesForm(fd: FormData) {
  return seriesSchema.safeParse({
    name: str(fd, "name"),
    slug: str(fd, "slug").toLowerCase(),
    description: str(fd, "description"),
    seasonYear: str(fd, "seasonYear"),
    status: str(fd, "status") || "draft",
    pointsTable: str(fd, "pointsTable"),
    participationPoints: str(fd, "participationPoints"),
    countingRule: str(fd, "countingRule") || "all",
    bestNCount: str(fd, "bestNCount"),
    tiebreakers: [1, 2, 3, 4].map((i) => str(fd, `tiebreaker${i}`)),
  });
}

// ---------------------------------------------------------------------------- tournaments

const wibField = (required: boolean) =>
  z
    .string()
    .refine((v) => (v === "" ? !required : parseWibLocal(v) !== null), required ? "requiredDate" : "date")
    .transform((v) => (v === "" ? null : parseWibLocal(v)));

/** "1", "1.5" or "2,0" to hundredths (100, 150, 200). Allowed: 0.01x to 10x. */
export function parseMultiplier(value: string): number | null {
  const v = value.trim().replace(",", ".");
  if (v === "") return 100;
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(v)) return null;
  const hundredths = Math.round(Number(v) * 100);
  return hundredths >= 1 && hundredths <= 1000 ? hundredths : null;
}

export const formatMultiplier = (hundredths: number) =>
  (hundredths / 100).toFixed(2).replace(/\.?0+$/, "");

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
    pointsMultiplier: z.string().transform((v, ctx) => {
      const m = parseMultiplier(v);
      if (m === null) {
        ctx.addIssue({ code: "custom", message: "multiplier" });
        return z.NEVER;
      }
      return m;
    }),
  })
  .superRefine((v, ctx) => {
    if (v.startsAt && v.endsAt && v.endsAt < v.startsAt)
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "endsBeforeStart" });
    if (v.registrationOpensAt && v.registrationClosesAt && v.registrationClosesAt <= v.registrationOpensAt)
      ctx.addIssue({ code: "custom", path: ["registrationClosesAt"], message: "closesBeforeOpens" });
    if (v.startsAt && v.registrationClosesAt && v.registrationClosesAt > v.startsAt)
      ctx.addIssue({ code: "custom", path: ["registrationClosesAt"], message: "closesAfterStart" });
  })
  .transform((v) => ({ ...v, startsAt: v.startsAt as Date, slug: v.slug || slugify(v.name) }));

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
    pointsMultiplier: str(fd, "pointsMultiplier"),
  });
}

const sponsorSchema = z.object({
  name: z.string().min(1, "required").max(80, "tooLong"),
  websiteUrl: z
    .string()
    .refine((v) => v === "" || (/^https?:\/\//.test(v) && URL.canParse(v)), "url")
    .transform((v) => (v === "" ? null : v)),
  sortOrder: optionalInt(0, 999).transform((v) => v ?? 0),
  active: z.boolean(),
});

export type SponsorInput = z.output<typeof sponsorSchema>;

export function parseSponsorForm(fd: FormData) {
  return sponsorSchema.safeParse({
    name: str(fd, "name"),
    websiteUrl: str(fd, "websiteUrl"),
    sortOrder: str(fd, "sortOrder"),
    active: fd.get("active") === "on",
  });
}
