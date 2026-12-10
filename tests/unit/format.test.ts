import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatIdr } from "@/lib/format";

// 14 Feb 2027 19:00 WIB = 12:00 UTC
const sample = Date.UTC(2027, 1, 14, 12, 0);

describe("formatDateTime", () => {
  it("formats in Bahasa Indonesia, Jakarta time", () => {
    expect(formatDateTime(sample, "id")).toBe("Minggu, 14 Feb 2027, 19.00 WIB");
  });
  it("formats in English with a colon", () => {
    expect(formatDateTime(sample, "en")).toBe("Sunday, 14 Feb 2027, 19:00 WIB");
  });
  it("uses Jakarta's date when UTC is still the previous day", () => {
    expect(formatDate(Date.UTC(2027, 1, 13, 20, 0), "id")).toBe("14 Feb 2027");
  });
});

describe("formatIdr", () => {
  it.each([
    [0, "Rp 0"],
    [500, "Rp 500"],
    [50000, "Rp 50.000"],
    [1250000, "Rp 1.250.000"],
    [-75000, "-Rp 75.000"],
  ])("%i -> %s", (amount, expected) => expect(formatIdr(amount)).toBe(expected));
  it("rejects non-integers", () => expect(() => formatIdr(10.5)).toThrow());
});
