import { asc, desc, eq, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { series, tournaments } from "@/db/schema";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminSeriesList() {
  await requireAdmin();
  const t = await getTranslations("admin.series");
  const ts = await getTranslations("series");
  const db = await getDb();
  const rows = await db
    .select({ id: series.id, name: series.name, slug: series.slug, status: series.status, seasonYear: series.seasonYear, season: series.season, count: sql<number>`count(${tournaments.id})` })
    .from(series)
    .leftJoin(tournaments, eq(tournaments.seriesId, series.id))
    .groupBy(series.id)
    .orderBy(desc(series.seasonYear), asc(series.name));

  return (
    <PageShell wide title={t("listTitle")} actions={<Link href="/admin/series/new" className={buttonVariants({ size: "sm" })}>{t("new")}</Link>}>
      {rows.length === 0 ? (
        <EmptyState>{t("empty")}</EmptyState>
      ) : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <Link href={`/admin/series/${r.id}`} className="font-semibold hover:underline">{r.name}</Link>
                  <p className="text-xs text-muted-foreground">
                    {[(r.season ?? r.seasonYear) && ts("season", { year: String(r.season ?? r.seasonYear) }), t("tournamentsCount", { count: r.count }), `/series/${r.slug}`].filter(Boolean).join(" · ")}
                  </p>
                </div>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">{ts(`status.${r.status}`)}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </PageShell>
  );
}
