import { SITE_NAME } from "@/lib/seo";

/**
 * schema.org structured data (BRIEF: SEO, GEO and AEO). Search engines read it for rich results and
 * answer engines quote it, so it only ever describes what the page itself shows.
 */
type Thing = Record<string, unknown>;

export function JsonLd({ data }: { data: Thing | Thing[] }) {
  // `<` is escaped so text from the database can never close the script tag.
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}

const ctx = "https://schema.org";
const abs = (base: string, path: string) => (/^https?:\/\//.test(path) ? path : `${base.replace(/\/$/, "")}${path.startsWith("/") ? "" : "/"}${path}`);
const iso = (d: Date | number | null | undefined) => (d == null ? undefined : new Date(d).toISOString());

export function organizationLd(base: string, extra?: { sameAs?: string[]; email?: string }) {
  return {
    "@context": ctx,
    "@type": "Organization",
    "@id": `${abs(base, "/")}#organization`,
    name: SITE_NAME,
    url: abs(base, "/"),
    logo: abs(base, "/logo-512.png"),
    ...(extra?.sameAs?.length ? { sameAs: extra.sameAs } : {}),
    ...(extra?.email ? { email: extra.email, contactPoint: { "@type": "ContactPoint", email: extra.email, contactType: "customer support", availableLanguage: ["id", "en"] } } : {}),
  };
}

export function websiteLd(base: string, description: string, inLanguage: string) {
  return {
    "@context": ctx,
    "@type": "WebSite",
    "@id": `${abs(base, "/")}#website`,
    name: SITE_NAME,
    url: abs(base, "/"),
    description,
    inLanguage,
    publisher: { "@id": `${abs(base, "/")}#organization` },
  };
}

export function breadcrumbLd(base: string, items: { name: string; path: string }[]) {
  return {
    "@context": ctx,
    "@type": "BreadcrumbList",
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, item: abs(base, item.path) })),
  };
}

export function itemListLd(base: string, name: string, items: { name: string; path: string }[]) {
  return {
    "@context": ctx,
    "@type": "ItemList",
    name,
    numberOfItems: items.length,
    itemListElement: items.map((item, i) => ({ "@type": "ListItem", position: i + 1, name: item.name, url: abs(base, item.path) })),
  };
}

export function faqLd(items: { q: string; a: string }[]) {
  return {
    "@context": ctx,
    "@type": "FAQPage",
    mainEntity: items.map((item) => ({ "@type": "Question", name: item.q, acceptedAnswer: { "@type": "Answer", text: item.a } })),
  };
}

type EventInput = {
  name: string;
  slug: string;
  description: string;
  startsAt: Date;
  endsAt: Date | null;
  status: string;
  isOnline: boolean;
  venueName: string | null;
  venueAddress: string | null;
  venueMapUrl: string | null;
  capacity: number | null;
  confirmed: number;
  entryFeeAmount: number | null;
  registrationOpensAt: Date | null;
  registrationClosesAt: Date | null;
  coverImageUrl: string | null;
  seriesName: string | null;
  seriesSlug: string | null;
};

/** A tournament as a schema.org SportsEvent, with its place, entry fee and spots left. */
export function sportsEventLd(base: string, e: EventInput, inLanguage: string) {
  const url = abs(base, `/tournaments/${e.slug}`);
  const full = e.capacity != null && e.confirmed >= e.capacity;
  const regOpen = e.status === "registration_open";
  const location = e.isOnline
    ? { "@type": "VirtualLocation", url }
    : {
        "@type": "Place",
        name: e.venueName ?? e.venueAddress ?? "Indonesia",
        address: e.venueAddress ? { "@type": "PostalAddress", streetAddress: e.venueAddress, addressCountry: "ID" } : { "@type": "PostalAddress", addressCountry: "ID" },
        ...(e.venueMapUrl ? { hasMap: e.venueMapUrl } : {}),
      };
  return {
    "@context": ctx,
    "@type": "SportsEvent",
    "@id": `${url}#event`,
    name: e.name,
    description: e.description,
    url,
    inLanguage,
    startDate: iso(e.startsAt),
    ...(e.endsAt ? { endDate: iso(e.endsAt) } : {}),
    eventStatus: e.status === "cancelled" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    eventAttendanceMode: e.isOnline ? "https://schema.org/OnlineEventAttendanceMode" : "https://schema.org/OfflineEventAttendanceMode",
    location,
    image: [e.coverImageUrl ? abs(base, e.coverImageUrl) : abs(base, `/tournaments/${e.slug}/opengraph-image`)],
    organizer: { "@type": "Organization", name: SITE_NAME, url: abs(base, "/") },
    offers: {
      "@type": "Offer",
      url,
      price: e.entryFeeAmount ?? 0,
      priceCurrency: "IDR",
      availability: full ? "https://schema.org/SoldOut" : regOpen ? "https://schema.org/InStock" : e.status === "published" ? "https://schema.org/PreOrder" : "https://schema.org/SoldOut",
      ...(e.registrationOpensAt ? { validFrom: iso(e.registrationOpensAt) } : {}),
      ...(e.registrationClosesAt ? { validThrough: iso(e.registrationClosesAt) } : {}),
    },
    ...(e.capacity != null ? { maximumAttendeeCapacity: e.capacity, remainingAttendeeCapacity: Math.max(0, e.capacity - e.confirmed) } : {}),
    ...(e.seriesSlug ? { superEvent: { "@type": "EventSeries", name: e.seriesName, url: abs(base, `/series/${e.seriesSlug}`) } } : {}),
  };
}

/** A series as a schema.org EventSeries listing its public tournaments. */
export function eventSeriesLd(
  base: string,
  s: { name: string; slug: string; description: string; seasonYear: number | null },
  events: { name: string; slug: string; startsAt: Date }[],
  inLanguage: string,
) {
  const url = abs(base, `/series/${s.slug}`);
  const dates = events.map((e) => e.startsAt.getTime()).sort((a, b) => a - b);
  return {
    "@context": ctx,
    "@type": "EventSeries",
    "@id": `${url}#series`,
    name: s.name,
    description: s.description,
    url,
    inLanguage,
    ...(dates.length ? { startDate: iso(dates[0]), endDate: iso(dates[dates.length - 1]) } : {}),
    organizer: { "@type": "Organization", name: SITE_NAME, url: abs(base, "/") },
    subEvent: events.map((e) => ({ "@type": "SportsEvent", name: e.name, url: abs(base, `/tournaments/${e.slug}`), startDate: iso(e.startsAt) })),
  };
}

/** A public player page: display name, city and avatar only, never contact details. */
export function profilePageLd(base: string, p: { displayName: string; city: string | null; image: string | null; createdAt: Date }, description: string) {
  const url = abs(base, `/players/${encodeURIComponent(p.displayName)}`);
  return {
    "@context": ctx,
    "@type": "ProfilePage",
    url,
    dateCreated: iso(p.createdAt),
    description,
    mainEntity: {
      "@type": "Person",
      name: p.displayName,
      url,
      ...(p.image ? { image: abs(base, p.image) } : {}),
      ...(p.city ? { homeLocation: { "@type": "Place", name: p.city } } : {}),
    },
  };
}

/** A news or recap post as a schema.org Article. */
export function articleLd(base: string, a: { title: string; description: string; path: string; image: string | null; publishedAt: Date; updatedAt: Date }, inLanguage: string) {
  return {
    "@context": ctx,
    "@type": "Article",
    headline: a.title,
    description: a.description,
    url: abs(base, a.path),
    inLanguage,
    datePublished: iso(a.publishedAt),
    dateModified: iso(a.updatedAt),
    ...(a.image ? { image: [abs(base, a.image)] } : {}),
    author: { "@id": `${abs(base, "/")}#organization` },
    publisher: { "@id": `${abs(base, "/")}#organization` },
  };
}
