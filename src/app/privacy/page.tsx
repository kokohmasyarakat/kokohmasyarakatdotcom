import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { Card } from "@/components/ui/card";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const [t, m] = await Promise.all([getTranslations("pages"), getTranslations("meta")]);
  return pageMetadata({ title: t("privacyTitle"), description: m("privacyDescription"), path: "/privacy" });
}

export default async function Page() {
  const t = await getTranslations("pages");
  return (
    <PageShell title={t("privacyTitle")}>
      <Card>
        <p className="whitespace-pre-line leading-relaxed">{t.raw("privacyBody") as string}</p>
      </Card>
    </PageShell>
  );
}
