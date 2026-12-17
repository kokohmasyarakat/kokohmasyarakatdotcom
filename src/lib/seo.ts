import type { Metadata } from "next";
import { getLocale } from "next-intl/server";
import { idPath } from "@/lib/lang-param";

/** Site-wide facts used by metadata, structured data, llms.txt and OG images. */
export const SITE_NAME = "Kokoh Masyarakat";
export const SITE_LOCALE = "en_GB";
export const SITE_ALT_LOCALE = "id_ID";
export const BRAND_COLOR = "#b91c1c";

/** Plain text from Markdown, cut to `max` characters on a word boundary, for descriptions. */
export function plainText(md: string | null | undefined, max = 160) {
  const text = (md ?? "")
    .replace(/!\[[^\]]*\]\([^)]*\)/g, " ")
    .replace(/\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/[#*_`>|~]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (text.length <= max) return text;
  const cut = text.slice(0, max - 1);
  // Keep the last word only when it ends exactly at the cut.
  const space = text[max - 1] === " " ? cut.length : cut.lastIndexOf(" ");
  return `${(space > max * 0.6 ? cut.slice(0, space) : cut).replace(/[\s.,;:]+$/, "")}…`;
}

/** A series' description, or null when it is empty or only repeats the series name. */
export function seriesBlurb(row: { name: string; description: string | null }) {
  const d = row.description?.trim();
  return d && plainText(d).toLowerCase() !== row.name.trim().toLowerCase() ? d : null;
}

type PageMetaInput = {
  /** Shown in the tab as "title | Kokoh Masyarakat" unless `absoluteTitle` is set. */
  title: string;
  description?: string;
  /** Path from the site root, used as the canonical URL and og:url. */
  path: string;
  absoluteTitle?: boolean;
  type?: "website" | "profile" | "article";
  noindex?: boolean;
  /** A social image URL; without it the route's opengraph-image file is used. */
  image?: string;
};

/**
 * One place that builds page metadata. Next.js replaces a parent's `openGraph` object instead of
 * merging it, so every page sets the full set here (site name, locale, url) to keep previews complete.
 * The image comes from the route's `opengraph-image.tsx` file, which Next.js adds on its own.
 */
export async function pageMetadata({ title, description, path, absoluteTitle, type = "website", noindex, image }: PageMetaInput): Promise<Metadata> {
  const shareTitle = absoluteTitle ? title : `${title} | ${SITE_NAME}`;
  // Each language has its own URL (English at the plain path, Indonesian at ?lang=id); see lang-param.ts.
  const id = (await getLocale()) === "id";
  const url = id ? idPath(path) : path;
  return {
    title: absoluteTitle ? { absolute: title } : title,
    description,
    alternates: { canonical: url, languages: { en: path, id: idPath(path), "x-default": path } },
    robots: noindex ? { index: false, follow: true } : undefined,
    openGraph: {
      title: shareTitle,
      description,
      url,
      siteName: SITE_NAME,
      locale: id ? SITE_ALT_LOCALE : SITE_LOCALE,
      alternateLocale: [id ? SITE_LOCALE : SITE_ALT_LOCALE],
      type,
      ...(image ? { images: [image] } : {}),
    },
    twitter: { card: "summary_large_image", title: shareTitle, description, ...(image ? { images: [image] } : {}) },
  };
}
