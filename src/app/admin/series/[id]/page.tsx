import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { SeriesForm } from "@/components/admin/series-form";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { series } from "@/db/schema";
import { seriesDefaults } from "@/lib/domain/form-defaults";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function EditSeriesPage({ params, searchParams }: PageProps<"/admin/series/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const created = (await searchParams).created === "1";
  const row = await (await getDb()).select().from(series).where(eq(series.id, id)).get();
  if (!row) notFound();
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
    </PageShell>
  );
}
