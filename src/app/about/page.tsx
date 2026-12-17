import type { Metadata } from "next";
import { getLocale, getTranslations } from "next-intl/server";
import { contentMetadata, ContentView } from "@/components/content/content-view";
import { getContentPage } from "@/lib/content-queries";
import { PageShell } from "@/components/page";
import { Card, CardTitle } from "@/components/ui/card";
import { getEnv } from "@/lib/env";
import { breadcrumbLd, faqLd, JsonLd } from "@/lib/json-ld";
import { pageMetadata } from "@/lib/seo";

/** The questions players ask most. The same text is shown on the page and in the FAQPage data. */
import { FAQ_KEYS } from "@/lib/content";

export async function generateMetadata(): Promise<Metadata> {
  const [found, locale] = await Promise.all([getContentPage("about", "page"), getLocale()]);
  if (found) return contentMetadata(found.page, locale, "/about", found.draft);
  const [t, m] = await Promise.all([getTranslations("pages"), getTranslations("meta")]);
  return pageMetadata({ title: t("aboutTitle"), description: m("aboutDescription"), path: "/about" });
}

export default async function Page() {
  // A published About page from /admin/pages replaces the default text and FAQ.
  const [found, locale] = await Promise.all([getContentPage("about", "page"), getLocale()]);
  if (found) return <ContentView page={found.page} draft={found.draft} locale={locale} path="/about" />;
  const [t, f, env] = await Promise.all([getTranslations("pages"), getTranslations("faq"), getEnv()]);
  const faq = FAQ_KEYS.map((key) => ({ key, q: f(`items.${key}.q`), a: f(`items.${key}.a`) }));
  const ld = [
    faqLd(faq),
    breadcrumbLd(env.AUTH_URL, [
      { name: "Kokoh Masyarakat", path: "/" },
      { name: t("aboutTitle"), path: "/about" },
    ]),
  ];
  return (
    <PageShell title={t("aboutTitle")}>
      <JsonLd data={ld} />
      <Card>
        <p className="whitespace-pre-line leading-relaxed">{t.raw("aboutBody") as string}</p>
      </Card>
      <Card>
        <CardTitle className="mb-4">{f("title")}</CardTitle>
        <dl className="space-y-5">
          {faq.map((item) => (
            <div key={item.key}>
              <dt className="font-semibold">{item.q}</dt>
              <dd className="mt-1 leading-relaxed text-muted-foreground">{item.a}</dd>
            </div>
          ))}
        </dl>
      </Card>
    </PageShell>
  );
}
