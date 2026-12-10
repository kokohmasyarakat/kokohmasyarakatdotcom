import { asc } from "drizzle-orm";
import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { TournamentForm } from "@/components/admin/tournament-form";
import { PageShell } from "@/components/page";
import { series } from "@/db/schema";
import { tournamentDefaults } from "@/lib/domain/form-defaults";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function NewTournamentPage({ searchParams }: PageProps<"/admin/tournaments/new">) {
  await requireAdmin();
  const t = await getTranslations("admin.tournaments");
  const seriesParam = (await searchParams).series;
  const options = await (await getDb()).select({ id: series.id, name: series.name }).from(series).orderBy(asc(series.name));
  const preselect = options.find((o) => o.id === seriesParam)?.id;
  return (
    <PageShell title={t("newTitle")}>
      <TournamentForm id={null} defaults={tournamentDefaults(undefined, preselect)} seriesOptions={options} />
    </PageShell>
  );
}
