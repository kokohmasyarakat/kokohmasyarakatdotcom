import type { FaqItem } from "@/db/schema";

/** Content pages that replace a built-in route's default text when published, and their paths. */
export const BUILTIN_PAGES = { about: "/about", rules: "/rules", privacy: "/privacy", terms: "/terms", faq: "/faq" } as const;
export type BuiltinSlug = keyof typeof BUILTIN_PAGES;
export const isBuiltin = (slug: string): slug is BuiltinSlug => slug in BUILTIN_PAGES;

/** The public path of a page or post. */
export const contentPath = (p: { slug: string; kind: string }) => (isBuiltin(p.slug) ? BUILTIN_PAGES[p.slug] : p.kind === "post" ? `/news/${p.slug}` : `/p/${p.slug}`);

type Row = {
  titleEn: string; titleId: string; bodyEn: string; bodyId: string;
  seoTitleEn: string | null; seoTitleId: string | null; seoDescriptionEn: string | null; seoDescriptionId: string | null;
  faq: FaqItem[];
};

/** The page in one language. Indonesian falls back to English field by field while it is empty. */
export function localize(p: Row, locale: string) {
  const id = locale === "id";
  const pick = (en: string | null, idv: string | null) => (id && idv ? idv : en || idv || "");
  return {
    title: pick(p.titleEn, p.titleId),
    body: pick(p.bodyEn, p.bodyId),
    seoTitle: pick(p.seoTitleEn, p.seoTitleId) || pick(p.titleEn, p.titleId),
    seoDescription: pick(p.seoDescriptionEn, p.seoDescriptionId),
    faq: p.faq.map((f) => ({ q: pick(f.qEn, f.qId), a: pick(f.aEn, f.aId) })).filter((f) => f.q && f.a),
  };
}

/**
 * FAQ as the admin types it, one block per question:
 *   Q: How do I join?
 *   A: Create an account, then …
 * An answer may span several lines. Returns null when a block is missing its Q or A.
 */
export function parseFaqText(text: string): { q: string; a: string }[] | null {
  const items: { q: string; a: string }[] = [];
  let cur: { q: string; a: string } | null = null;
  let field: "q" | "a" | null = null;
  for (const raw of text.replace(/\r\n/g, "\n").split("\n")) {
    const line = raw.trimEnd();
    const m = /^\s*([QqAa])\s*:\s?(.*)$/.exec(line);
    if (m && m[1]!.toLowerCase() === "q") {
      if (cur) items.push(cur);
      cur = { q: m[2]!.trim(), a: "" };
      field = "q";
    } else if (m && cur && field === "q") {
      cur.a = m[2]!.trim();
      field = "a";
    } else if (line.trim() && cur && field) {
      cur[field] = `${cur[field]}${field === "a" ? "\n" : " "}${line.trim()}`.trim();
    } else if (line.trim() && !cur) return null;
  }
  if (cur) items.push(cur);
  return items.every((i) => i.q && i.a) ? items : null;
}

export const formatFaqText = (items: { q: string; a: string }[]) => items.map((i) => `Q: ${i.q}\nA: ${i.a}`).join("\n\n");

/** Pairs the English and Indonesian FAQ lists by position; both must have the same length (or one be empty). */
export function pairFaq(en: { q: string; a: string }[], id: { q: string; a: string }[]): FaqItem[] | null {
  if (en.length && id.length && en.length !== id.length) return null;
  const n = Math.max(en.length, id.length);
  return Array.from({ length: n }, (_, i) => ({ qEn: en[i]?.q ?? "", aEn: en[i]?.a ?? "", qId: id[i]?.q ?? "", aId: id[i]?.a ?? "" }));
}

/** The default FAQ in messages (faq.items.*), used until an FAQ content page is published. */
export const FAQ_KEYS = ["join", "full", "points", "results", "fee", "privacy"] as const;
