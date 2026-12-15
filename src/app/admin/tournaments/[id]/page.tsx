import { asc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CoverUpload } from "@/components/admin/cover-upload";
import { TournamentControls } from "@/components/admin/tournament-controls";
import { TournamentForm } from "@/components/admin/tournament-form";
import { PageShell } from "@/components/page";
import { StatusBadge } from "@/components/tournaments/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { series, tournaments } from "@/db/schema";
import { tournamentDefaults } from "@/lib/domain/form-defaults";
import { isPublicStatus, TOURNAMENT_TRANSITIONS } from "@/lib/domain/tournament-status";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function EditTournamentPage({ params, searchParams }: PageProps<"/admin/tournaments/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const created = (await searchParams).created === "1";
  const db = await getDb();
  const [row, options] = await Promise.all([
    db.select().from(tournaments).where(eq(tournaments.id, id)).get(),
    db.select({ id: series.id, name: series.name }).from(series).orderBy(asc(series.name)),
  ]);
  if (!row) notFound();
  const t = await getTranslations("admin.tournaments");

  return (
    <PageShell
      wide
      title={t("editTitle")}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/tournaments/${row.id}/entries`} className={buttonVariants({ size: "sm" })}>{t("entries")}</Link>
          <Link href={`/admin/tournaments/${row.id}/results`} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("results")}</Link>
          {isPublicStatus(row.status) && <Link href={`/tournaments/${row.slug}`} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("viewPublic")}</Link>}
        </div>
      }
    >
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <TournamentForm id={row.id} defaults={tournamentDefaults(row)} seriesOptions={options} created={created} />
        <div className="space-y-6 lg:sticky lg:top-4">
          <Card className="space-y-4">
            <div className="flex items-center justify-between gap-2">
              <CardTitle>{t("statusTitle")}</CardTitle>
              <StatusBadge status={row.status} />
            </div>
            <TournamentControls id={row.id} next={[...TOURNAMENT_TRANSITIONS[row.status]]} />
          </Card>
          <Card className="space-y-4">
            <CardTitle>{t("cover")}</CardTitle>
            <CoverUpload endpoint={`/api/admin/tournaments/${row.id}/cover`} image={row.coverImageUrl} />
          </Card>
        </div>
      </div>
    </PageShell>
  );
}
