import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { contentMetadata, ContentView } from "@/components/content/content-view";
import { PageShell } from "@/components/page";
import { Card } from "@/components/ui/card";
import { FAQ_KEYS } from "@/lib/content";
import { getContentPage } from "@/lib/content-queries";
import { getEnv } from "@/lib/env";
import { breadcrumbLd, faqLd, JsonLd } from "@/lib/json-ld";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const [found, locale] = await Promise.all([getContentPage("faq", "page"), getLocale()]);
  if (found) return contentMetadata(found.page, locale, "/faq", found.draft);
  const f = await getTranslations("faq");
  return pageMetadata({ title: f("title"), description: f("description"), path: "/faq" });
}

/** Questions and answers on their own page, so answer engines can quote one URL (FAQPage data). */
export default async function FaqPage() {
  const [found, locale] = await Promise.all([getContentPage("faq", "page"), getLocale()]);
  if (found) return <ContentView page={found.page} draft={found.draft} locale={locale} path="/faq" />;
  const [f, env] = await Promise.all([getTranslations("faq"), getEnv()]);
  const items = FAQ_KEYS.map((k) => ({ q: f(`items.${k}.q`), a: f(`items.${k}.a`) }));
  return (
    <PageShell title={f("title")}>
      <JsonLd data={[faqLd(items), breadcrumbLd(env.AUTH_URL, [{ name: "Kokoh Masyarakat", path: "/" }, { name: f("title"), path: "/faq" }])]} />
      <Card>
        <dl className="space-y-5">
          {items.map((i) => (
            <div key={i.q}>
              <dt className="font-semibold"><h2>{i.q}</h2></dt>
              <dd className="mt-1 leading-relaxed text-muted-foreground">{i.a}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </PageShell>
  );
}
