import { getTranslations } from "next-intl/server";
import { Markdown } from "@/components/markdown";
import { PageShell } from "@/components/page";
import { Card, CardTitle } from "@/components/ui/card";
import type { contentPages } from "@/db/schema";
import { localize } from "@/lib/content";
import { getEnv } from "@/lib/env";
import { articleLd, breadcrumbLd, faqLd, JsonLd } from "@/lib/json-ld";
import { pageMetadata, plainText } from "@/lib/seo";

type Page = typeof contentPages.$inferSelect;

/** Metadata from the page's SEO fields: title, description, social image and indexing. */
export function contentMetadata(p: Page, locale: string, path: string, draft = false) {
  const l = localize(p, locale);
  return pageMetadata({
    title: l.seoTitle,
    description: l.seoDescription || plainText(l.body) || undefined,
    path,
    type: p.kind === "post" ? "article" : "website",
    noindex: draft || !p.indexable,
    image: p.ogImageUrl ?? undefined,
  });
}

/** A content page or post: Markdown body, an optional FAQ (with FAQPage data) and breadcrumbs. */
export async function ContentView({ page, draft, locale, path, crumb }: { page: Page; draft: boolean; locale: string; path: string; crumb?: { name: string; path: string } }) {
  const [env, t] = await Promise.all([getEnv(), getTranslations("content")]);
  const l = localize(page, locale);
  const ld = [
    breadcrumbLd(env.AUTH_URL, [{ name: "Kokoh Masyarakat", path: "/" }, ...(crumb ? [crumb] : []), { name: l.title, path }]),
    ...(l.faq.length ? [faqLd(l.faq)] : []),
    ...(page.kind === "post" ? [articleLd(env.AUTH_URL, { title: l.title, description: l.seoDescription || plainText(l.body), path, image: page.ogImageUrl, publishedAt: page.publishedAt ?? page.createdAt, updatedAt: page.updatedAt }, locale)] : []),
  ];
  return (
    <PageShell title={l.title}>
      <JsonLd data={ld} />
      {draft && <p className="rounded-lg border border-amber-400 bg-amber-50 p-3 text-sm">{t("draftNotice")}</p>}
      {l.body && (
        <Card>
          <Markdown>{l.body}</Markdown>
        </Card>
      )}
      {l.faq.length > 0 && (
        <Card>
          <CardTitle className="mb-4">{t("faqTitle")}</CardTitle>
          <dl className="space-y-5">
            {l.faq.map((f, i) => (
              <div key={i}>
                <dt className="font-semibold">
                  <h3>{f.q}</h3>
                </dt>
                <dd className="mt-1 whitespace-pre-line leading-relaxed text-muted-foreground">{f.a}</dd>
              </div>
            ))}
          </dl>
        </Card>
      )}
    </PageShell>
  );
}
