import { asc, desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { StatusBadge } from "@/components/tournaments/status-badge";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { Select } from "@/components/ui/controls";
import { series, TOURNAMENT_STATUSES, tournaments } from "@/db/schema";
import type { TournamentStatus } from "@/lib/domain/tournament-status";
import { formatDateTime, type Locale } from "@/lib/format";
import { confirmedCountSql, getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminTournamentList({ searchParams }: PageProps<"/admin/tournaments">) {
  await requireAdmin();
  const t = await getTranslations("admin.tournaments");
  const ts = await getTranslations("tournament.status");
  const locale = (await getLocale()) as Locale;
  const statusParam = (await searchParams).status;
  const status = (TOURNAMENT_STATUSES as readonly string[]).includes(String(statusParam)) ? (statusParam as TournamentStatus) : null;

  const db = await getDb();
  const rows = await db
    .select({ id: tournaments.id, name: tournaments.name, startsAt: tournaments.startsAt, status: tournaments.status, capacity: tournaments.capacity, seriesName: series.name, confirmed: confirmedCountSql })
    .from(tournaments)
    .leftJoin(series, eq(series.id, tournaments.seriesId))
    .where(status ? eq(tournaments.status, status) : undefined)
    .orderBy(status === "completed" ? desc(tournaments.startsAt) : asc(tournaments.startsAt));

  return (
    <PageShell wide title={t("listTitle")} actions={<Link href="/admin/tournaments/new" className={buttonVariants({ size: "sm" })}>{t("new")}</Link>}>
      <form className="flex flex-wrap items-end gap-2" method="get">
        <label className="space-y-1.5">
          <span className="block text-sm font-medium">{t("col.status")}</span>
          <Select name="status" defaultValue={status ?? ""} className="w-56">
            <option value="">{t("all")}</option>
            {TOURNAMENT_STATUSES.map((s) => <option key={s} value={s}>{ts(s)}</option>)}
          </Select>
        </label>
        <Button type="submit" variant="outline">{t("filter")}</Button>
      </form>
      {rows.length === 0 ? (
        <EmptyState>{t("empty")}</EmptyState>
      ) : (
        <Card className="overflow-x-auto p-0 sm:p-0">
          <table className="w-full min-w-[640px] text-left text-sm">
            <thead className="border-b border-border bg-muted text-xs uppercase text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3">{t("col.date")}</th>
                <th scope="col" className="px-4 py-3">{t("col.name")}</th>
                <th scope="col" className="px-4 py-3">{t("col.series")}</th>
                <th scope="col" className="px-4 py-3">{t("col.status")}</th>
                <th scope="col" className="px-4 py-3 text-right">{t("col.players")}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {rows.map((r) => (
                <tr key={r.id} className="hover:bg-muted/50">
                  <td className="whitespace-nowrap px-4 py-3 text-muted-foreground">{formatDateTime(r.startsAt, locale)}</td>
                  <td className="px-4 py-3 font-medium"><Link href={`/admin/tournaments/${r.id}`} className="hover:underline">{r.name}</Link></td>
                  <td className="px-4 py-3 text-muted-foreground">{r.seriesName ?? "-"}</td>
                  <td className="px-4 py-3"><StatusBadge status={r.status} /></td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.confirmed}{r.capacity ? ` / ${r.capacity}` : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Card>
      )}
    </PageShell>
  );
}
