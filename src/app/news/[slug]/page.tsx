import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { contentMetadata, ContentView } from "@/components/content/content-view";
import { isBuiltin } from "@/lib/content";
import { getContentPage } from "@/lib/content-queries";

export async function generateMetadata({ params }: PageProps<"/news/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const [found, locale] = await Promise.all([isBuiltin(slug) ? null : getContentPage(slug, "post"), getLocale()]);
  return found ? contentMetadata(found.page, locale, `/news/${slug}`, found.draft) : {};
}

export default async function Page({ params }: PageProps<"/news/[slug]">) {
  const { slug } = await params;
  const found = isBuiltin(slug) ? null : await getContentPage(slug, "post");
  if (!found) notFound();
  return <ContentView page={found.page} draft={found.draft} locale={await getLocale()} path={`/news/${slug}`} crumb={{ name: (await getTranslations("content"))("newsTitle"), path: "/news" }} />;
}
