import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { Card, CardTitle } from "@/components/ui/card";
import { getEnv } from "@/lib/env";
import { breadcrumbLd, faqLd, JsonLd } from "@/lib/json-ld";
import { pageMetadata } from "@/lib/seo";

/** The questions players ask most. The same text is shown on the page and in the FAQPage data. */
const FAQ_KEYS = ["join", "full", "points", "results", "fee", "privacy"] as const;

export async function generateMetadata(): Promise<Metadata> {
  const [t, m] = await Promise.all([getTranslations("pages"), getTranslations("meta")]);
  return pageMetadata({ title: t("aboutTitle"), description: m("aboutDescription"), path: "/about" });
}

export default async function Page() {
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
