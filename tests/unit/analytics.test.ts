import { describe, expect, it } from "vitest";
import { metaEventPayload } from "@/lib/analytics/capi";
import { CONSENT_VERSION, formatConsent, parseConsent, readCookie } from "@/lib/analytics/consent";
import { browserFromUa, deviceFromUa, isBot, parseHit, sourceOf, wibDay } from "@/lib/analytics/parse";
import { trackingSettings } from "@/lib/settings";

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 350.0";
const ANDROID_TAB = "Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";
const MAC = "Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Safari/605.1.15";

describe("user agent parsing", () => {
  it("tells devices, in-app browsers and bots apart", () => {
    expect([deviceFromUa(IPHONE), deviceFromUa(ANDROID_TAB), deviceFromUa(MAC)]).toEqual(["mobile", "tablet", "desktop"]);
    expect([browserFromUa(IPHONE), browserFromUa(ANDROID_TAB), browserFromUa(MAC)]).toEqual(["Instagram", "Chrome", "Safari"]);
    expect(isBot("Mozilla/5.0 (compatible; Googlebot/2.1)")).toBe(true);
    expect(isBot("Mozilla/5.0 (compatible; KokohSeoCheck/1.0)")).toBe(false);
    expect(isBot(null)).toBe(true);
    expect(isBot(IPHONE)).toBe(false);
  });
});

describe("parseHit", () => {
  it("keeps the path and UTM tags, and only the referring host", () => {
    expect(parseHit("/tournaments/open-3/?utm_source=Instagram&utm_medium=Social&utm_campaign=Open%203&fbclid=x", "https://l.instagram.com/some/private/path?u=1", "kokohmasyarakat.com")).toEqual({
      path: "/tournaments/open-3",
      referrerHost: "l.instagram.com",
      utmSource: "instagram",
      utmMedium: "social",
      utmCampaign: "Open 3",
      utmContent: null,
      utmTerm: null,
    });
  });
  it("drops the site's own host as referrer and refuses non-site and private paths", () => {
    expect(parseHit("/", "https://www.kokohmasyarakat.com/about", "kokohmasyarakat.com")?.referrerHost).toBeNull();
    expect(parseHit("https://evil.example/x", null, "kokohmasyarakat.com")).toBeNull();
    expect(parseHit("//evil.example/x", null, "kokohmasyarakat.com")).toBeNull();
    expect(parseHit("/admin/users", null, "kokohmasyarakat.com")).toBeNull();
    expect(parseHit("/api/t", null, "kokohmasyarakat.com")).toBeNull();
    expect(parseHit("/me", "not a url", "kokohmasyarakat.com")).toMatchObject({ path: "/me", referrerHost: null });
  });
  it("names the source by UTM, then referrer, then direct", () => {
    expect(sourceOf({ utmSource: "tiktok", referrerHost: "google.com" })).toBe("tiktok");
    expect(sourceOf({ utmSource: null, referrerHost: "google.com" })).toBe("google.com");
    expect(sourceOf({ utmSource: null, referrerHost: null })).toBe("(direct)");
  });
  it("counts days in WIB", () => {
    expect(wibDay(Date.UTC(2026, 11, 31, 17, 30))).toBe("2027-01-01");
  });
});

describe("consent cookie", () => {
  const c = { id: "3f2c6a9e-1b2c-4d5e-8f90-123456789abc", version: CONSENT_VERSION, analytics: true, marketing: false, at: 1765950000000 };
  it("round-trips", () => {
    expect(parseConsent(formatConsent(c))).toEqual(c);
  });
  it("asks again after a policy change and rejects junk", () => {
    expect(parseConsent(formatConsent({ ...c, version: "2020-01-01" }))).toBeNull();
    expect(parseConsent("x.y.11.1")).toBeNull();
    expect(parseConsent(undefined)).toBeNull();
  });
  it("reads one cookie from a header", () => {
    expect(readCookie(`a=1; km_consent=${encodeURIComponent(formatConsent(c))}; b=2`, "km_consent")).toBe(formatConsent(c));
    expect(readCookie("a=1", "km_consent")).toBeNull();
    // A malformed escape in the cookie must not crash the beacon or a page.
    expect(readCookie("km_consent=%E0%A4%A", "km_consent")).toBeNull();
  });
});

describe("settings and the Conversions API payload", () => {
  it("accepts real pixel ids and refuses others", () => {
    expect(trackingSettings.parse({ metaPixelId: "123456789012345", ga4Id: "G-ABC123XYZ", googleAdsId: "AW-1234567", tiktokPixelId: "C1A2B3C4D5E6F7G8H9I0" }).ga4Id).toBe("G-ABC123XYZ");
    expect(trackingSettings.safeParse({ metaPixelId: "<script>" }).success).toBe(false);
    expect(trackingSettings.parse({})).toMatchObject({ metaPixelId: "", ga4Id: "" });
  });
  it("hashes the email and user id, never sends them plain", async () => {
    const body = await metaEventPayload({ name: "Lead", eventId: "e1", url: "https://x/t", email: " Budi@Example.com ", userId: "u1", userAgent: "UA", fbp: null, fbc: null, now: 1_700_000_000_000 });
    const json = JSON.stringify(body);
    expect(json).not.toContain("budi@example.com");
    expect(body.data[0]!.user_data.em[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(body.data[0]).toMatchObject({ event_name: "Lead", event_id: "e1", event_time: 1_700_000_000, action_source: "website" });
  });
});
