import { describe, expect, it } from "vitest";
import { parseSponsorForm } from "@/lib/domain/forms";
import { applyOverrides } from "@/lib/site-text";

describe("applyOverrides", () => {
  const messages = { home: { heroTitle: "Default", other: "Keep" }, pages: { aboutBody: "About" } };
  it("writes editable keys and leaves the rest and the original alone", () => {
    const out = applyOverrides(messages, { "home.heroTitle": "New {not ICU}", "pages.aboutBody": "Line 1\nLine 2" });
    expect(out.home).toEqual({ heroTitle: "New {not ICU}", other: "Keep" });
    expect(out.pages.aboutBody).toBe("Line 1\nLine 2");
    expect(messages.home.heroTitle).toBe("Default");
  });
  it("ignores keys that are not editable", () => {
    expect(applyOverrides(messages, { "home.other": "x", "nav.home": "y" })).toEqual(messages);
  });
});

describe("parseSponsorForm", () => {
  const fd = (v: Record<string, string>) => {
    const f = new FormData();
    for (const [k, x] of Object.entries(v)) f.set(k, x);
    return f;
  };
  it("accepts a minimal sponsor", () => {
    expect(parseSponsorForm(fd({ name: "Toko A", websiteUrl: "", sortOrder: "" })).data).toEqual({ name: "Toko A", websiteUrl: null, level: "sponsor", weight: 2, sortOrder: 0, active: false });
  });
  it("adds https:// to a bare domain and keeps the level and weight", () => {
    expect(parseSponsorForm(fd({ name: "Marvel", websiteUrl: "marvel.co.id", level: "partner", weight: "4", sortOrder: "" })).data).toMatchObject({ websiteUrl: "https://marvel.co.id", level: "partner", weight: 4 });
  });
  it("rejects a non-http link and a missing name", () => {
    const r = parseSponsorForm(fd({ name: "", websiteUrl: "javascript:alert(1)", sortOrder: "1", active: "on" }));
    expect(r.success).toBe(false);
    expect(r.error?.issues.map((i) => i.message).sort()).toEqual(["required", "url"]);
  });
});
