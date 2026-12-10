import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { Card } from "@/components/ui/card";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pages");
  return { title: t("rulesTitle") };
}

export default async function Page() {
  const t = await getTranslations("pages");
  return (
    <PageShell title={t("rulesTitle")}>
      <Card>
        <p className="leading-relaxed">{t("rulesBody")}</p>
      </Card>
    </PageShell>
  );
}
