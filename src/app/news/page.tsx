import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { Card, EmptyState } from "@/components/ui/card";
import { localize } from "@/lib/content";
import { listPublishedPosts } from "@/lib/content-queries";
import { formatDate, type Locale } from "@/lib/format";
import { pageMetadata, plainText } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("content");
  return pageMetadata({ title: t("newsTitle"), description: t("newsDescription"), path: "/news" });
}

export default async function NewsPage() {
  const [t, locale, posts] = await Promise.all([getTranslations("content"), getLocale(), listPublishedPosts()]);
  return (
    <PageShell title={t("newsTitle")}>
      {posts.length === 0 ? (
        <EmptyState>{t("newsEmpty")}</EmptyState>
      ) : (
        posts.map((p) => {
          const l = localize(p, locale);
          return (
            <Card key={p.id}>
              <h2 className="text-lg font-semibold"><Link href={`/news/${p.slug}`} className="hover:underline">{l.title}</Link></h2>
              {p.publishedAt && <p className="text-xs text-muted-foreground">{formatDate(p.publishedAt, locale as Locale)}</p>}
              <p className="mt-2 text-sm text-muted-foreground">{l.seoDescription || plainText(l.body, 220)}</p>
            </Card>
          );
        })
      )}
    </PageShell>
  );
}
