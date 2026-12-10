import { describe, expect, it } from "vitest";
import { TOURNAMENT_STATUSES } from "@/db/schema";
import {
  formatMultiplier,
  parseMultiplier,
  parseSeriesForm,
  parseTournamentForm,
} from "@/lib/domain/forms";
import {
  DEFAULT_POINTS_TABLE_TEXT,
  formatPointsTable,
  parsePointsTable,
  pointsBands,
} from "@/lib/domain/points-table";
import { slugify } from "@/lib/domain/slug";
import { canTransition, TOURNAMENT_TRANSITIONS } from "@/lib/domain/tournament-status";
import { parseWibLocal, toWibLocal } from "@/lib/domain/wib";

const fd = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};

describe("points table", () => {
  it("parses the default table into one row per place", () => {
    const r = parsePointsTable(DEFAULT_POINTS_TABLE_TEXT);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.rows).toHaveLength(16);
    expect(r.rows[0]).toEqual({ place: 1, points: 100 });
    expect(r.rows.find((x) => x.place === 7)).toEqual({ place: 7, points: 35 });
    expect(r.rows.at(-1)).toEqual({ place: 16, points: 20 });
  });

  it("round-trips through the text form", () => {
    const r = parsePointsTable(DEFAULT_POINTS_TABLE_TEXT);
    if (!r.ok) throw new Error("parse failed");
    expect(formatPointsTable(r.rows)).toBe(DEFAULT_POINTS_TABLE_TEXT);
  });

  it("accepts colons, en dashes and blank lines", () => {
    const r = parsePointsTable("1: 10\n\n2–3 : 5");
    expect(r.ok && r.rows).toEqual([
      { place: 1, points: 10 },
      { place: 2, points: 5 },
      { place: 3, points: 5 },
    ]);
  });

  it("reports the line of a bad, reversed or overlapping rule", () => {
    expect(parsePointsTable("1 = 10\nfirst = 5")).toEqual({ ok: false, line: 2 });
    expect(parsePointsTable("8-5 = 10")).toEqual({ ok: false, line: 1 });
    expect(parsePointsTable("1-4 = 10\n3 = 5")).toEqual({ ok: false, line: 2 });
    expect(parsePointsTable("0 = 5")).toEqual({ ok: false, line: 1 });
    expect(parsePointsTable("   ")).toEqual({ ok: false, line: 1 });
  });

  it("groups consecutive equal places into bands", () => {
    expect(pointsBands([{ place: 2, points: 5 }, { place: 1, points: 5 }, { place: 4, points: 5 }])).toEqual([
      { from: 1, to: 2, points: 5 },
      { from: 4, to: 4, points: 5 },
    ]);
  });
});

describe("tournament status transitions", () => {
  it("lists a rule for every status", () => {
    expect(Object.keys(TOURNAMENT_TRANSITIONS).sort()).toEqual([...TOURNAMENT_STATUSES].sort());
  });
  it("allows the normal flow", () => {
    expect(canTransition("draft", "published")).toBe(true);
    expect(canTransition("published", "registration_open")).toBe(true);
    expect(canTransition("registration_open", "registration_closed")).toBe(true);
    expect(canTransition("registration_closed", "in_progress")).toBe(true);
    expect(canTransition("in_progress", "completed")).toBe(true);
  });
  it("refuses skipping ahead, cancelling a completed event and reopening a cancelled one", () => {
    expect(canTransition("draft", "completed")).toBe(false);
    expect(canTransition("completed", "cancelled")).toBe(false);
    expect(canTransition("cancelled", "registration_open")).toBe(false);
    expect(canTransition("draft", "draft")).toBe(false);
  });
});

describe("WIB date-times", () => {
  it("treats a datetime-local value as UTC+7", () => {
    expect(parseWibLocal("2027-02-14T19:00")?.toISOString()).toBe("2027-02-14T12:00:00.000Z");
    expect(parseWibLocal("2027-01-01T03:30")?.toISOString()).toBe("2026-12-31T20:30:00.000Z");
  });
  it("round-trips", () => {
    expect(toWibLocal(parseWibLocal("2027-02-14T19:00"))).toBe("2027-02-14T19:00");
    expect(toWibLocal(null)).toBe("");
  });
  it("rejects impossible dates and other formats", () => {
    expect(parseWibLocal("2027-02-30T10:00")).toBeNull();
    expect(parseWibLocal("2027-02-14T24:00")).toBeNull();
    expect(parseWibLocal("14/02/2027 19:00")).toBeNull();
  });
});

describe("slugs and multipliers", () => {
  it("slugifies names", () => {
    expect(slugify("Kokoh Masyarakat Open #5")).toBe("kokoh-masyarakat-open-5");
    expect(slugify("  Café — Final!! ")).toBe("cafe-final");
  });
  it("parses multipliers to hundredths", () => {
    expect(parseMultiplier("")).toBe(100);
    expect(parseMultiplier("1.5")).toBe(150);
    expect(parseMultiplier("2,0")).toBe(200);
    expect(parseMultiplier("0")).toBeNull();
    expect(parseMultiplier("11")).toBeNull();
    expect(parseMultiplier("abc")).toBeNull();
    expect(formatMultiplier(150)).toBe("1.5");
    expect(formatMultiplier(200)).toBe("2");
  });
});

describe("series form", () => {
  const base = { name: "Series 2027", status: "active", pointsTable: DEFAULT_POINTS_TABLE_TEXT, countingRule: "all", tiebreaker1: "most_wins", tiebreaker2: "best_single_finish" };
  it("fills the slug and keeps the chosen tiebreakers in order", () => {
    const r = parseSeriesForm(fd(base));
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.slug).toBe("series-2027");
    expect(r.data.tiebreakers).toEqual(["most_wins", "best_single_finish"]);
    expect(r.data.participationPoints).toBe(0);
    expect(r.data.bestNCount).toBeNull();
  });
  it("needs a count for best N and refuses repeated tiebreakers", () => {
    const a = parseSeriesForm(fd({ ...base, countingRule: "best_n" }));
    expect(a.success).toBe(false);
    expect(a.error?.issues[0]?.path).toEqual(["bestNCount"]);
    const b = parseSeriesForm(fd({ ...base, tiebreaker2: "most_wins" }));
    expect(b.error?.issues[0]?.message).toBe("tiebreakers");
  });
  it("names the bad points line", () => {
    const r = parseSeriesForm(fd({ ...base, pointsTable: "1 = 100\noops" }));
    expect(r.error?.issues[0]?.message).toBe("pointsLine:2");
  });
});

describe("tournament form", () => {
  const base = { name: "Open #5", startsAt: "2027-03-01T19:00", pointsMultiplier: "1" };
  it("parses a minimal tournament", () => {
    const r = parseTournamentForm(fd({ ...base, entryFeeAmount: "Rp 50.000", isOnline: "on" }));
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.slug).toBe("open-5");
    expect(r.data.entryFeeAmount).toBe(50000);
    expect(r.data.isOnline).toBe(true);
    expect(r.data.capacity).toBeNull();
    expect(r.data.seriesId).toBeNull();
    expect(r.data.startsAt.toISOString()).toBe("2027-03-01T12:00:00.000Z");
  });
  it("checks the date order", () => {
    const paths = (v: Record<string, string>) => parseTournamentForm(fd({ ...base, ...v })).error?.issues.map((i) => i.message);
    expect(paths({ endsAt: "2027-03-01T18:00" })).toContain("endsBeforeStart");
    expect(paths({ registrationOpensAt: "2027-02-10T10:00", registrationClosesAt: "2027-02-01T10:00" })).toContain("closesBeforeOpens");
    expect(paths({ registrationClosesAt: "2027-03-02T10:00" })).toContain("closesAfterStart");
    expect(paths({ startsAt: "" })).toContain("requiredDate");
  });
  it("only accepts https map links and sensible numbers", () => {
    const msgs = (v: Record<string, string>) => parseTournamentForm(fd({ ...base, ...v })).error?.issues.map((i) => i.message);
    expect(msgs({ venueMapUrl: "javascript:alert(1)" })).toContain("url");
    expect(msgs({ capacity: "0" })).toContain("range");
    expect(msgs({ capacity: "ten" })).toContain("number");
    expect(msgs({ pointsMultiplier: "20" })).toContain("multiplier");
  });
});
