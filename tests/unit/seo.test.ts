import { describe, expect, it, vi } from "vitest";
import { breadcrumbLd, faqLd, sportsEventLd } from "@/lib/json-ld";
import { pageMetadata, plainText, seriesBlurb } from "@/lib/seo";

const BASE = "https://kokohmasyarakat.com";

const locale = vi.hoisted(() => ({ value: "en" }));
vi.mock("next-intl/server", () => ({ getLocale: async () => locale.value }));

describe("plainText", () => {
  it("strips Markdown and keeps link text", () => {
    expect(plainText("## Format\n**Swiss** 5 ronde, lihat [peraturan](/rules)")).toBe("Format Swiss 5 ronde, lihat peraturan");
  });
  it("cuts on a word boundary with an ellipsis", () => {
    const out = plainText("satu dua tiga empat lima enam tujuh delapan", 20);
    expect(out.length).toBeLessThanOrEqual(20);
    expect(out).toBe("satu dua tiga empat…");
  });
  it("handles empty input", () => expect(plainText(null)).toBe(""));
});

describe("pageMetadata", () => {
  it("sets canonical, full Open Graph and a large X card", async () => {
    locale.value = "en";
    const m = await pageMetadata({ title: "Turnamen", description: "d", path: "/tournaments" });
    expect(m.alternates?.canonical).toBe("/tournaments");
    expect(m.alternates?.languages).toEqual({ en: "/tournaments", id: "/tournaments?lang=id", "x-default": "/tournaments" });
    expect(m.openGraph).toMatchObject({ title: "Turnamen | Kokoh Masyarakat", url: "/tournaments", siteName: "Kokoh Masyarakat", locale: "en_GB" });
    expect(m.twitter).toMatchObject({ card: "summary_large_image" });
    expect(m.robots).toBeUndefined();
  });
  it("points the Indonesian page's canonical at its own URL", async () => {
    locale.value = "id";
    const m = await pageMetadata({ title: "Turnamen", path: "/tournaments" });
    expect(m.alternates?.canonical).toBe("/tournaments?lang=id");
    expect(m.openGraph).toMatchObject({ url: "/tournaments?lang=id", locale: "id_ID" });
    locale.value = "en";
  });
  it("marks private pages noindex", async () => {
    expect((await pageMetadata({ title: "Masuk", path: "/login", noindex: true })).robots).toEqual({ index: false, follow: true });
  });
});

describe("structured data", () => {
  const event = {
    name: "Open #1",
    slug: "open-1",
    description: "Turnamen pertama.",
    startsAt: new Date("2026-10-12T12:00:00Z"),
    endsAt: null,
    status: "registration_open",
    isOnline: false,
    venueName: "GOR Kokoh",
    venueAddress: "Jl. Merdeka 1, Surabaya",
    venueMapUrl: null,
    capacity: 16,
    confirmed: 16,
    entryFeeAmount: 50000,
    registrationOpensAt: null,
    registrationClosesAt: null,
    coverImageUrl: null,
    seriesName: "Seri 2027",
    seriesSlug: "seri-2027",
  };

  it("describes a full in-person tournament as sold out with its place and series", () => {
    const ld = sportsEventLd(BASE, event, "id");
    expect(ld).toMatchObject({
      "@type": "SportsEvent",
      url: `${BASE}/tournaments/open-1`,
      startDate: "2026-10-12T12:00:00.000Z",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode",
      location: { "@type": "Place", name: "GOR Kokoh" },
      offers: { price: 50000, priceCurrency: "IDR", availability: "https://schema.org/SoldOut" },
      remainingAttendeeCapacity: 0,
      superEvent: { "@type": "EventSeries", url: `${BASE}/series/seri-2027` },
      image: [`${BASE}/tournaments/open-1/opengraph-image`],
    });
  });

  it("uses a virtual location for online tournaments and InStock while open", () => {
    const ld = sportsEventLd(BASE, { ...event, isOnline: true, confirmed: 3 }, "id");
    expect(ld.location).toEqual({ "@type": "VirtualLocation", url: `${BASE}/tournaments/open-1` });
    expect(ld.offers.availability).toBe("https://schema.org/InStock");
  });

  it("numbers breadcrumbs and FAQ answers", () => {
    expect(breadcrumbLd(BASE, [{ name: "A", path: "/" }, { name: "B", path: "/b" }]).itemListElement[1]).toEqual({ "@type": "ListItem", position: 2, name: "B", item: `${BASE}/b` });
    expect(faqLd([{ q: "Q?", a: "A." }]).mainEntity[0]).toEqual({ "@type": "Question", name: "Q?", acceptedAnswer: { "@type": "Answer", text: "A." } });
  });
});

describe("seriesBlurb", () => {
  it("drops a description that only repeats the name", () => {
    expect(seriesBlurb({ name: "Liga Marvel Koko(H)", description: "Liga Marvel Koko(H)" })).toBeNull();
    expect(seriesBlurb({ name: "Liga", description: "  **liga** " })).toBeNull();
    expect(seriesBlurb({ name: "Liga", description: null })).toBeNull();
    expect(seriesBlurb({ name: "Liga", description: "Ten events in Bandung." })).toBe("Ten events in Bandung.");
  });
});
