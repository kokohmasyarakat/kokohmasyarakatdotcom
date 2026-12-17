import { describe, expect, it } from "vitest";
import { contentPath, formatFaqText, localize, pairFaq, parseFaqText } from "@/lib/content";
import { parseContentForm } from "@/lib/domain/forms";
import { auditHtml, auditSite } from "@/lib/seo-audit";

describe("FAQ text", () => {
  it("parses Q/A blocks with multi-line answers and formats them back", () => {
    const items = parseFaqText("Q: How do I join?\nA: Make an account.\nThen press Join.\n\nQ: Fee?\nA: See the page.");
    expect(items).toEqual([{ q: "How do I join?", a: "Make an account.\nThen press Join." }, { q: "Fee?", a: "See the page." }]);
    expect(parseFaqText(formatFaqText(items!))).toEqual(items);
  });
  it("refuses text without the Q:/A: shape, and allows empty", () => {
    expect(parseFaqText("Just some text")).toBeNull();
    expect(parseFaqText("Q: Only a question")).toBeNull();
    expect(parseFaqText("")).toEqual([]);
  });
  it("pairs languages by position", () => {
    expect(pairFaq([{ q: "a", a: "b" }], [])).toEqual([{ qEn: "a", aEn: "b", qId: "", aId: "" }]);
    expect(pairFaq([{ q: "a", a: "b" }], [{ q: "c", a: "d" }, { q: "e", a: "f" }])).toBeNull();
  });
});

describe("content pages", () => {
  const page = { titleEn: "Rules", titleId: "", bodyEn: "Body", bodyId: "Isi", seoTitleEn: null, seoTitleId: null, seoDescriptionEn: "Desc", seoDescriptionId: null, faq: [{ qEn: "Q?", aEn: "A", qId: "T?", aId: "J" }] };
  it("falls back to English field by field", () => {
    expect(localize(page, "id")).toEqual({ title: "Rules", body: "Isi", seoTitle: "Rules", seoDescription: "Desc", faq: [{ q: "T?", a: "J" }] });
  });
  it("maps slugs to routes", () => {
    expect(contentPath({ slug: "privacy", kind: "page" })).toBe("/privacy");
    expect(contentPath({ slug: "open-2-recap", kind: "post" })).toBe("/news/open-2-recap");
    expect(contentPath({ slug: "sponsors", kind: "page" })).toBe("/p/sponsors");
  });
  it("validates the form", () => {
    const fd = (v: Record<string, string>) => {
      const f = new FormData();
      for (const [k, x] of Object.entries(v)) f.set(k, x);
      return f;
    };
    const ok = parseContentForm(fd({ titleEn: "Open 3 Recap!", kind: "post", status: "published", indexable: "on", faqEn: "Q: a?\nA: b", faqId: "" }));
    expect(ok.success && ok.data).toMatchObject({ slug: "open-3-recap", kind: "post", indexable: true, faq: [{ qEn: "a?", aEn: "b" }] });
    expect(parseContentForm(fd({ titleEn: "X page", faqEn: "nonsense" }))).toEqual({ success: false, errors: { faqEn: "faq" } });
    expect(parseContentForm(fd({ titleEn: "X page", ogImageUrl: "javascript:alert(1)" })).success).toBe(false);
  });
});

const ORIGIN = "https://kokohmasyarakat.com";
const page = (head: string, main: string) => `<html><head>${head}</head><body><header><a href="/">Home</a></header><main>${main}</main></body></html>`;
const words = (n: number) => Array.from({ length: n }, (_, i) => `kata${i}`).join(" ");

describe("auditHtml", () => {
  it("passes a complete page and scores it ready for answer engines", () => {
    const html = page(
      `<title>Tanya jawab turnamen | Kokoh Masyarakat</title><meta name="description" content="${"Cara ikut turnamen Kokoh Masyarakat, biaya, poin seri dan hasil. ".repeat(2).trim()}">
       <link rel="canonical" href="${ORIGIN}/faq"><link rel="alternate" hreflang="id" href="${ORIGIN}/id/faq"><meta property="og:image" content="/og.png">
       <script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"a"}]}</script>`,
      `<h1>FAQ</h1><dl><dt>How do I join?</dt><dd>${words(200)}</dd><dt>What does it cost?</dt><dd>${words(150)}</dd></dl><a href="/tournaments">t</a><a href="/rules">r</a><a href="${ORIGIN}/leaderboard">l</a><img src="/x.png" alt="">`,
    );
    const a = auditHtml(html, "/faq", ORIGIN);
    expect(a.issues).toEqual([]);
    expect(a).toMatchObject({ ldTypes: ["FAQPage", "Question"], questions: 2, internalLinks: 3, aeoScore: 100 });
  });
  it("flags missing basics with severities", () => {
    const a = auditHtml(page(`<title>Hi</title><script type="application/ld+json">{bad</script>`, `<h1>A</h1><h1>B</h1><img src="/a.png"><p>short</p>`), "/x", ORIGIN);
    const codes = Object.fromEntries(a.issues.map((i) => [i.code, i.severity]));
    expect(codes).toMatchObject({ titleShort: "warning", descriptionMissing: "error", canonicalMissing: "warning", ldInvalid: "error", h1Multiple: "warning", altMissing: "warning", thinContent: "warning", hreflangMissing: "notice" });
  });
  it("treats noindex pages leniently", () => {
    const a = auditHtml(page(`<title>Log in | Kokoh Masyarakat</title><meta name="robots" content="noindex, follow">`, "<h1>Log in</h1>"), "/login", ORIGIN);
    expect(a.noindex).toBe(true);
    expect(a.issues.find((i) => i.code === "descriptionMissing")?.severity).toBe("notice");
    expect(a.issues.some((i) => i.code === "thinContent")).toBe(false);
  });
});

describe("auditSite", () => {
  it("reads robots, sitemap and llms.txt and samples player pages", async () => {
    const players = Array.from({ length: 9 }, (_, i) => `<url><loc>${ORIGIN}/players/p${i}</loc></url>`).join("");
    const files: Record<string, { status: number; text: string }> = {
      "/robots.txt": { status: 200, text: "User-agent: *\nAllow: /\nDisallow: /admin\n\nSitemap: https://kokohmasyarakat.com/sitemap.xml" },
      "/sitemap.xml": { status: 200, text: `<urlset><url><loc>${ORIGIN}</loc></url><url><loc>${ORIGIN}/faq</loc></url>${players}</urlset>` },
      "/llms.txt": { status: 200, text: "# Kokoh Masyarakat\nLiga Marvel Hero Rush TCG" },
      "/": { status: 200, text: page(`<title>Liga Marvel Hero Rush TCG | Kokoh Masyarakat</title><script type="application/ld+json">{"@type":"Organization"}</script>`, "<h1>Home</h1>") },
    };
    const fetched: string[] = [];
    const r = await auditSite(async (p) => (fetched.push(p), files[p] ?? { status: 404, text: "" }), ORIGIN, { primaryKeyword: "Marvel Hero Rush", sameAs: false, contact: true, verified: false, playerSample: 2 });
    expect(r.robots).toEqual({ status: 200, sitemapListed: true, blocksAll: false });
    expect(r.sitemap.urls).toBe(11);
    expect(r.llms.mentionsKeyword).toBe(true);
    expect(r.entity).toMatchObject({ organization: true, keywordInHomeTitle: true, contact: true });
    expect(r.pages.map((p) => p.path)).toEqual(["/", "/faq", "/players/p0", "/players/p1"]);
    expect(r.skipped).toBe(7);
    expect(r.pages.find((p) => p.path === "/faq")?.issues[0]?.code).toBe("status");
  });
});
