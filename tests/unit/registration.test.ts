import { describe, expect, it } from "vitest";
import { csvCell, toCsv } from "@/lib/domain/csv";
import { canAdminTransition, freesPlace, joinBlocker, joinOutcome, withdrawOpen } from "@/lib/domain/registration-status";
import { entryMessage } from "@/lib/email/templates";

const now = new Date("2027-03-01T10:00:00Z");
const open = { status: "registration_open", startsAt: new Date("2027-03-06T03:00:00Z"), registrationOpensAt: null, registrationClosesAt: new Date("2027-03-05T00:00:00Z"), capacity: 4, requiresApproval: false, waitlistEnabled: true };
const player = { emailVerified: true, banned: false };

describe("joining rules for the UI", () => {
  it("outcome follows capacity, approval and waitlist", () => {
    expect(joinOutcome({ capacity: 4, confirmed: 3, requiresApproval: false, waitlistEnabled: true })).toBe("confirmed");
    expect(joinOutcome({ capacity: 4, confirmed: 3, requiresApproval: true, waitlistEnabled: true })).toBe("pending");
    expect(joinOutcome({ capacity: 4, confirmed: 4, requiresApproval: true, waitlistEnabled: true })).toBe("waitlisted");
    expect(joinOutcome({ capacity: 4, confirmed: 4, requiresApproval: false, waitlistEnabled: false })).toBe("full");
    expect(joinOutcome({ capacity: null, confirmed: 999, requiresApproval: false, waitlistEnabled: false })).toBe("confirmed");
  });

  it("says why the Join button is missing", () => {
    expect(joinBlocker({ user: player, tournament: open, confirmed: 0, now })).toBeNull();
    expect(joinBlocker({ user: null, tournament: open, confirmed: 0, now })).toBe("login");
    expect(joinBlocker({ user: { ...player, emailVerified: false }, tournament: open, confirmed: 0, now })).toBe("unverified");
    expect(joinBlocker({ user: { ...player, banned: true }, tournament: open, confirmed: 0, now })).toBe("banned");
    expect(joinBlocker({ user: player, tournament: { ...open, status: "published" }, confirmed: 0, now })).toBe("not_open");
    expect(joinBlocker({ user: player, tournament: { ...open, registrationOpensAt: new Date("2027-03-02T00:00:00Z") }, confirmed: 0, now })).toBe("not_yet");
    expect(joinBlocker({ user: player, tournament: { ...open, registrationClosesAt: now }, confirmed: 0, now })).toBe("closed");
    expect(joinBlocker({ user: player, tournament: { ...open, waitlistEnabled: false }, confirmed: 4, now })).toBe("full");
    // Registration left open past the start time.
    expect(joinBlocker({ user: player, tournament: { ...open, registrationClosesAt: null, startsAt: now }, confirmed: 0, now })).toBe("closed");
  });

  it("withdrawing is only possible while registration is open", () => {
    expect(withdrawOpen(open, now)).toBe(true);
    expect(withdrawOpen({ ...open, status: "registration_closed" }, now)).toBe(false);
    expect(withdrawOpen({ ...open, registrationClosesAt: now }, now)).toBe(false);
    expect(withdrawOpen({ ...open, registrationClosesAt: null, startsAt: now }, now)).toBe(false);
  });

  it("admin status changes and which ones free a place", () => {
    expect(canAdminTransition("pending", "confirmed")).toBe(true);
    expect(canAdminTransition("withdrawn", "confirmed")).toBe(false);
    expect(canAdminTransition("rejected", "confirmed")).toBe(false);
    expect(freesPlace("confirmed", "rejected")).toBe(true);
    expect(freesPlace("confirmed", "no_show")).toBe(false);
    expect(freesPlace("pending", "rejected")).toBe(false);
  });
});

describe("CSV export", () => {
  it("quotes cells and neutralises spreadsheet formulas", () => {
    expect(csvCell('say "hi"')).toBe('"say ""hi"""');
    expect(csvCell("=HYPERLINK(\"x\")")).toBe('"\'=HYPERLINK(""x"")"');
    expect(csvCell("+62 812")).toBe('"\'+62 812"');
    expect(csvCell(null)).toBe('""');
    expect(toCsv([["a", 1]])).toBe('﻿"a","1"\r\n');
  });
});

describe("entry emails", () => {
  const ref = { name: "Pekan 1", when: { id: "Sab, 6 Mar", en: "Sat, 6 Mar" }, url: "https://kokohmasyarakat.com/tournaments/pekan-1" };
  it("are bilingual, link the tournament and include payment details when unpaid", () => {
    const m = entryMessage("a@example.com", "confirmed", ref, { payment: { amount: "Rp 25.000", notes: "BCA 123" } });
    expect(m.subject).toContain("Kamu terdaftar");
    expect(m.subject).toContain("You're in");
    expect(m.text).toContain("Rp 25.000");
    expect(m.text).toContain("BCA 123");
    expect(m.text).toContain(ref.url);
  });
  it("tell a waitlisted player their place", () => {
    expect(entryMessage("a@example.com", "waitlisted", ref, { position: 3 }).text).toContain("position 3");
  });
});
