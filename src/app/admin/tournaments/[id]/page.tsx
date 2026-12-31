import { asc, eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { deleteTournament } from "@/app/admin/tournaments/actions";
import { CoverUpload } from "@/components/admin/cover-upload";
import { DeleteWithConfirm } from "@/components/admin/delete-with-confirm";
import { Organizers } from "@/components/admin/organizers";
import { TournamentControls } from "@/components/admin/tournament-controls";
import { TournamentForm } from "@/components/admin/tournament-form";
import { PageShell } from "@/components/page";
import { StatusBadge } from "@/components/tournaments/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { registrations, results, series, tournaments } from "@/db/schema";
import { tournamentDefaults } from "@/lib/domain/form-defaults";
import { isPublicStatus, TOURNAMENT_TRANSITIONS } from "@/lib/domain/tournament-status";
import { organizersOf } from "@/lib/organizer";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function EditTournamentPage({ params, searchParams }: PageProps<"/admin/tournaments/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const created = (await searchParams).created === "1";
  const db = await getDb();
  const [row, options, counts, organizers] = await Promise.all([
    db.select().from(tournaments).where(eq(tournaments.id, id)).get(),
    db.select({ id: series.id, name: series.name }).from(series).orderBy(asc(series.name)),
    db
      .select({
        entries: sql<number>`(select count(*) from ${registrations} where ${registrations.tournamentId} = ${id})`,
        results: sql<number>`(select count(*) from ${results} where ${results.tournamentId} = ${id})`,
      })
      .from(sql`(select 1)`)
      .get(),
    organizersOf(db, id),
  ]);
  if (!row) notFound();
  const t = await getTranslations("admin.tournaments");
  const to = await getTranslations("admin.organizers");

  return (
    <PageShell
      wide
      title={t("editTitle")}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/tournaments/${row.id}/entries`} className={buttonVariants({ size: "sm" })}>{t("entries")}</Link>
          <Link href={`/admin/tournaments/${row.id}/results`} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("results")}</Link>
          {row.status !== "draft" && <Link href={`/organizer/${row.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>{to("run")}</Link>}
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
          <Card className="space-y-3">
            <CardTitle>{to("title")}</CardTitle>
            <Organizers tournamentId={row.id} organizers={organizers} />
          </Card>
          <Card className="space-y-4">
            <CardTitle>{t("cover")}</CardTitle>
            <CoverUpload endpoint={`/api/admin/tournaments/${row.id}/cover`} image={row.coverImageUrl} />
          </Card>
          <Card className="space-y-3">
            <CardTitle>{t("deleteTitle")}</CardTitle>
            <DeleteWithConfirm
              label={t("delete")}
              warning={t("deleteWarning", { entries: counts?.entries ?? 0, results: counts?.results ?? 0 })}
              action={deleteTournament.bind(null, row.id)}
            />
          </Card>
        </div>
      </div>
    </PageShell>
  );
}
