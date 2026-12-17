// The SEO, GEO and AEO checker behind /admin/seo. It fetches public pages the way a crawler sees
// them (no cookies, no JavaScript) and checks the HTML with plain string parsing, so it runs the
// same in the Worker and in tests. Issue codes have a fix text in messages (admin.seo.issues).

export const SEO_AUDIT_KEY = "seo:lastAudit";

export type Severity = "error" | "warning" | "notice";
export type Issue = { code: string; severity: Severity; detail?: string };

export type PageAudit = {
  path: string;
  status: number;
  title: string;
  description: string;
  canonical: string | null;
  hreflang: string[];
  noindex: boolean;
  ogImage: boolean;
  ldTypes: string[];
  h1: number;
  questions: number;
  internalLinks: number;
  imagesMissingAlt: number;
  words: number;
  aeoScore: number;
  issues: Issue[];
};

const decode = (s: string) =>
  s.replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#x27;|&#39;/g, "'").replace(/&nbsp;/g, " ");

/** The attributes of every tag with this name, as lower-cased maps. */
function tags(html: string, name: string) {
  const out: Record<string, string>[] = [];
  for (const m of html.matchAll(new RegExp(`<${name}\\b([^>]*)>`, "gi"))) {
    const attrs: Record<string, string> = {};
    for (const a of m[1]!.matchAll(/([\w:-]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+)))?/g)) attrs[a[1]!.toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? "");
    out.push(attrs);
  }
  return out;
}

const text = (html: string) => decode(html.replace(/<(script|style|noscript|svg)\b[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();

function ldTypesOf(html: string) {
  const types = new Set<string>();
  let invalid = false;
  const walk = (v: unknown) => {
    if (Array.isArray(v)) return v.forEach(walk);
    if (v && typeof v === "object") {
      const t = (v as Record<string, unknown>)["@type"];
      if (typeof t === "string") types.add(t);
      if (Array.isArray(t)) t.forEach((x) => typeof x === "string" && types.add(x));
      for (const [k, x] of Object.entries(v)) if (k !== "@type" && k !== "@context") walk(x);
    }
  };
  for (const m of html.matchAll(/<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try {
      walk(JSON.parse(m[1]!));
    } catch {
      invalid = true;
    }
  }
  return { types: [...types].sort(), invalid };
}

/** Checks one page's HTML. `path` is the page's path; `origin` the site's own origin. */
export function auditHtml(html: string, path: string, origin: string, status = 200): PageAudit {
  const issues: Issue[] = [];
  const add = (code: string, severity: Severity, detail?: string) => issues.push({ code, severity, ...(detail ? { detail } : {}) });
  const head = html.slice(0, html.search(/<body\b/i) > 0 ? html.search(/<body\b/i) : html.length);
  const title = decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(head)?.[1] ?? "").trim();
  const metas = tags(head, "meta");
  const meta = (attr: string, value: string) => metas.find((m) => m[attr]?.toLowerCase() === value)?.content ?? null;
  const description = (meta("name", "description") ?? "").trim();
  const links = tags(head, "link");
  const canonical = links.find((l) => l.rel?.toLowerCase() === "canonical")?.href ?? null;
  const hreflang = links.filter((l) => l.rel?.toLowerCase() === "alternate" && l.hreflang).map((l) => l.hreflang!);
  const noindex = /noindex/i.test(meta("name", "robots") ?? "");
  const ogImage = !!meta("property", "og:image");
  const { types: ldTypes, invalid } = ldTypesOf(html);
  const main = /<main\b[^>]*>([\s\S]*?)<\/main>/i.exec(html)?.[1] ?? html;
  const words = text(main).split(" ").filter((w) => /\p{L}/u.test(w)).length;
  const h1 = (main.match(/<h1\b/gi) ?? []).length;
  const questions = [...main.matchAll(/<(h2|h3|dt)\b[^>]*>([\s\S]*?)<\/\1>/gi)].filter((m) => text(m[2]!).endsWith("?")).length;
  const host = new URL(origin).host;
  const hrefs = new Set(
    tags(main, "a")
      .map((a) => a.href ?? "")
      .filter((h) => h.startsWith("/") ? !h.startsWith("//") : (() => { try { return new URL(h).host === host; } catch { return false; } })())
      .map((h) => h.replace(origin, "").split("#")[0]),
  );
  hrefs.delete(path);
  const imagesMissingAlt = tags(main, "img").filter((i) => !("alt" in i)).length;

  if (status >= 400) add("status", "error", String(status));
  if (!title) add("titleMissing", "error");
  else if (title.length > 65) add("titleLong", "warning", String(title.length));
  else if (title.length < 15) add("titleShort", "warning", String(title.length));
  if (!description) add("descriptionMissing", noindex ? "notice" : "error");
  else if (description.length > 165) add("descriptionLong", "warning", String(description.length));
  else if (description.length < 50) add("descriptionShort", "warning", String(description.length));
  if (!canonical) add("canonicalMissing", "warning");
  else if (canonical.replace(origin, "").replace(/\/$/, "") !== path.replace(/\/$/, "") && !noindex) add("canonicalOther", "notice", canonical);
  if (hreflang.length === 0) add("hreflangMissing", "notice");
  if (!ogImage) add("ogImageMissing", "warning");
  if (invalid) add("ldInvalid", "error");
  if (ldTypes.length === 0) add("ldMissing", "warning");
  if (h1 !== 1) add(h1 === 0 ? "h1Missing" : "h1Multiple", "warning", String(h1));
  if (imagesMissingAlt) add("altMissing", "warning", String(imagesMissingAlt));
  if (!noindex && hrefs.size < 3) add("fewInternalLinks", "notice", String(hrefs.size));
  if (!noindex && words < 200) add("thinContent", words < 80 ? "warning" : "notice", String(words));
  if (noindex) add("noindex", "notice");

  // Answer-engine readiness: can an assistant lift a clear answer from this page?
  const hasFaq = ldTypes.includes("FAQPage");
  const aeoScore =
    (hasFaq ? 25 : 0) + (questions >= 2 ? 20 : questions === 1 ? 10 : 0) + (words >= 300 ? 20 : words >= 150 ? 10 : 0) + (description ? 10 : 0) + (ldTypes.length ? 15 : 0) + (hrefs.size >= 3 ? 10 : 0);
  return { path, status, title, description, canonical, hreflang, noindex, ogImage, ldTypes, h1, questions, internalLinks: hrefs.size, imagesMissingAlt, words, aeoScore, issues };
}

export type SiteAudit = {
  ranAt: number;
  robots: { status: number; sitemapListed: boolean; blocksAll: boolean };
  sitemap: { status: number; urls: number };
  llms: { status: number; words: number; mentionsKeyword: boolean | null };
  entity: { organization: boolean; sameAs: boolean; contact: boolean; keywordInHomeTitle: boolean | null; searchConsoleVerified: boolean };
  pages: PageAudit[];
  skipped: number;
};

export type Fetcher = (path: string) => Promise<{ status: number; text: string }>;

/**
 * Crawls the sitemap. Every page except player profiles is checked; player profiles (many,
 * all built from one template) are sampled. Returns site-level and per-page results.
 */
export async function auditSite(fetchPage: Fetcher, origin: string, opts: { primaryKeyword: string; sameAs: boolean; contact: boolean; verified: boolean; maxPages?: number; playerSample?: number }): Promise<SiteAudit> {
  const [robots, sitemap, llms] = await Promise.all([fetchPage("/robots.txt"), fetchPage("/sitemap.xml"), fetchPage("/llms.txt")]);
  const all = [...sitemap.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => {
    try {
      return new URL(decode(m[1]!.trim())).pathname;
    } catch {
      return null;
    }
  }).filter((p): p is string => !!p);
  const players = all.filter((p) => p.startsWith("/players/"));
  const rest = all.filter((p) => !p.startsWith("/players/"));
  const chosen = [...rest, ...players.slice(0, opts.playerSample ?? 5)].slice(0, opts.maxPages ?? 60);
  const pages: PageAudit[] = [];
  for (let i = 0; i < chosen.length; i += 5) {
    const batch = await Promise.all(chosen.slice(i, i + 5).map(async (p) => {
      const r = await fetchPage(p).catch(() => ({ status: 0, text: "" }));
      return auditHtml(r.text, p, origin, r.status);
    }));
    pages.push(...batch);
  }
  const home = pages.find((p) => p.path === "/");
  const kw = opts.primaryKeyword.trim().toLowerCase();
  const robotsStar = /user-agent:\s*\*\s*\n(?:(?!user-agent)[^\n]*\n?)*/i.exec(robots.text)?.[0] ?? "";
  return {
    ranAt: Date.now(),
    robots: { status: robots.status, sitemapListed: /^sitemap:/im.test(robots.text), blocksAll: /^disallow:\s*\/\s*$/im.test(robotsStar) },
    sitemap: { status: sitemap.status, urls: all.length },
    llms: { status: llms.status, words: llms.text.split(/\s+/).filter(Boolean).length, mentionsKeyword: kw ? llms.text.toLowerCase().includes(kw) : null },
    entity: {
      organization: !!home?.ldTypes.includes("Organization"),
      sameAs: opts.sameAs,
      contact: opts.contact,
      keywordInHomeTitle: kw ? !!home?.title.toLowerCase().includes(kw) : null,
      searchConsoleVerified: opts.verified,
    },
    pages,
    skipped: all.length - chosen.length,
  };
}
