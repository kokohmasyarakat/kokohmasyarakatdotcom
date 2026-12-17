import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { Card } from "@/components/ui/card";
import { BUILTIN_PAGES } from "@/lib/content";
import { getContentPage } from "@/lib/content-queries";
import { pageMetadata } from "@/lib/seo";
import { contentMetadata, ContentView } from "./content-view";

/**
 * Privacy, terms and rules: the published content page from /admin/pages when there is one,
 * otherwise the site text (messages, editable in /admin/content) as before.
 */
export function staticPage(slug: "privacy" | "terms" | "rules") {
  const path = BUILTIN_PAGES[slug];
  return {
    async generateMetadata(): Promise<Metadata> {
      const [found, locale] = await Promise.all([getContentPage(slug, "page"), getLocale()]);
      if (found) return contentMetadata(found.page, locale, path, found.draft);
      const [t, m] = await Promise.all([getTranslations("pages"), getTranslations("meta")]);
      return pageMetadata({ title: t(`${slug}Title`), description: m(`${slug}Description`), path });
    },
    async Page() {
      const [found, locale] = await Promise.all([getContentPage(slug, "page"), getLocale()]);
      if (found) return <ContentView page={found.page} draft={found.draft} locale={locale} path={path} />;
      const t = await getTranslations("pages");
      return (
        <PageShell title={t(`${slug}Title`)}>
          <Card>
            <p className="whitespace-pre-line leading-relaxed">{t.raw(`${slug}Body`) as string}</p>
          </Card>
        </PageShell>
      );
    },
  };
}
