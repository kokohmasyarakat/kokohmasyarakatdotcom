import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getLocale } from "next-intl/server";
import { contentMetadata, ContentView } from "@/components/content/content-view";
import { isBuiltin } from "@/lib/content";
import { getContentPage } from "@/lib/content-queries";

export async function generateMetadata({ params }: PageProps<"/p/[slug]">): Promise<Metadata> {
  const { slug } = await params;
  const [found, locale] = await Promise.all([isBuiltin(slug) ? null : getContentPage(slug, "page"), getLocale()]);
  return found ? contentMetadata(found.page, locale, `/p/${slug}`, found.draft) : {};
}

export default async function Page({ params }: PageProps<"/p/[slug]">) {
  const { slug } = await params;
  const found = isBuiltin(slug) ? null : await getContentPage(slug, "page");
  if (!found) notFound();
  return <ContentView page={found.page} draft={found.draft} locale={await getLocale()} path={`/p/${slug}`} />;
}
