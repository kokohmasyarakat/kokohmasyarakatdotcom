import { eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { deleteSeries } from "@/app/admin/series/actions";
import { DeleteWithConfirm } from "@/components/admin/delete-with-confirm";
import { SeriesForm } from "@/components/admin/series-form";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { series, tournaments } from "@/db/schema";
import { seriesDefaults } from "@/lib/domain/form-defaults";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function EditSeriesPage({ params, searchParams }: PageProps<"/admin/series/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const created = (await searchParams).created === "1";
  const db = await getDb();
  const row = await db.select().from(series).where(eq(series.id, id)).get();
  if (!row) notFound();
  const count = (await db.select({ n: sql<number>`count(*)` }).from(tournaments).where(eq(tournaments.seriesId, id)).get())?.n ?? 0;
  const t = await getTranslations("admin.series");
  return (
    <PageShell
      title={t("editTitle")}
      actions={
        <>
          <Link href={`/admin/tournaments/new?series=${row.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>{(await getTranslations("admin.tournaments"))("new")}</Link>
          {row.status !== "draft" && <Link href={`/series/${row.slug}`} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("viewPublic")}</Link>}
        </>
      }
    >
      <SeriesForm id={row.id} defaults={seriesDefaults(row)} created={created} />
      <Card className="space-y-3">
        <CardTitle>{t("deleteTitle")}</CardTitle>
        <DeleteWithConfirm label={t("delete")} warning={t("deleteWarning", { count })} action={deleteSeries.bind(null, row.id)} />
      </Card>
    </PageShell>
  );
}
