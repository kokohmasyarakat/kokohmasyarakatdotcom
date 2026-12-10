import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SeriesForm } from "@/components/admin/series-form";
import { PageShell } from "@/components/page";
import { seriesDefaults } from "@/lib/domain/form-defaults";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function NewSeriesPage() {
  await requireAdmin();
  const t = await getTranslations("admin.series");
  return (
    <PageShell title={t("newTitle")}>
      <SeriesForm id={null} defaults={seriesDefaults()} />
    </PageShell>
  );
}
