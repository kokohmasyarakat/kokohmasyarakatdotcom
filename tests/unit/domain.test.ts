import { describe, expect, it } from "vitest";
import { TOURNAMENT_STATUSES } from "@/db/schema";
import { parseSeriesForm, parseTournamentForm } from "@/lib/domain/forms";
import { slugify } from "@/lib/domain/slug";
import { canTransition, TOURNAMENT_TRANSITIONS } from "@/lib/domain/tournament-status";
import { parseWibLocal, toWibLocal } from "@/lib/domain/wib";

const fd = (values: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(values)) f.set(k, v);
  return f;
};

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

describe("slugs", () => {
  it("slugifies names", () => {
    expect(slugify("Kokoh Masyarakat Open #5")).toBe("kokoh-masyarakat-open-5");
    expect(slugify("  Café — Final!! ")).toBe("cafe-final");
  });
});

describe("series form", () => {
  const base = { name: "Series 2027", status: "active", bestNCount: "5", tiebreaker1: "best_single_finish", tiebreaker2: "most_wins" };
  it("fills the slug, keeps the chosen tiebreakers in order and counts the best X", () => {
    const r = parseSeriesForm(fd(base));
    expect(r.success).toBe(true);
    if (!r.success) return;
    expect(r.data.slug).toBe("series-2027");
    expect(r.data.tiebreakers).toEqual(["best_single_finish", "most_wins"]);
    expect(r.data).toMatchObject({ countingRule: "best_n", bestNCount: 5 });
  });
  it("needs X, and refuses repeated or retired tiebreakers", () => {
    const a = parseSeriesForm(fd({ ...base, bestNCount: "" }));
    expect(a.error?.issues[0]?.path).toEqual(["bestNCount"]);
    expect(parseSeriesForm(fd({ ...base, tiebreaker2: "best_single_finish" })).error?.issues[0]?.message).toBe("tiebreakers");
    expect(parseSeriesForm(fd({ ...base, tiebreaker2: "most_events_played" })).error?.issues[0]?.message).toBe("tiebreakers");
  });
});

describe("tournament form", () => {
  const bonus = { bonus_champion: "150", bonus_runnerUp: "80", bonus_top4: "40", bonus_top8: "15", bonus_top16: "0" };
  const base = { name: "Open #5", startsAt: "2027-03-01T19:00", ...bonus };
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
    expect(r.data.bonusPoints).toEqual({ champion: 150, runnerUp: 80, top4: 40, top8: 15, top16: 0 });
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
    expect(msgs({ bonus_top8: "" })).toContain("required");
    expect(msgs({ bonus_champion: "-5" })).toContain("number");
  });
});
