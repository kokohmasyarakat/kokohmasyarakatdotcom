import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { BarList, DailyChart, Funnel, num, pct, RangeTabs, StatTile } from "@/components/admin/analytics-bits";
import { PageShell } from "@/components/page";
import { Card, CardTitle } from "@/components/ui/card";
import { breakdown, daily, funnel, lastDays, overview, tournamentPerformance, type Dimension } from "@/lib/analytics/reports";
import { formatDate, type Locale } from "@/lib/format";
import { getEnv } from "@/lib/env";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

const LISTS: Dimension[] = ["source", "campaign", "referrer", "landing", "page", "device", "browser", "country", "city"];

export default async function AnalyticsPage({ searchParams }: PageProps<"/admin/analytics">) {
  await requireAdmin();
  const t = await getTranslations("admin.analytics");
  const locale = (await getLocale()) as Locale;
  const d = Number((await searchParams).days);
  const days = [7, 30, 90].includes(d) ? d : 30;
  const range = lastDays(days);
  const { DB } = await getEnv();
  const [ov, series, steps, perf, ...lists] = await Promise.all([
    overview(DB, range),
    daily(DB, range),
    funnel(DB, range),
    tournamentPerformance(DB, range),
    ...LISTS.map((dim) => breakdown(DB, dim, range, dim === "page" ? 15 : 10)),
  ]);

  return (
    <PageShell wide title={t("title")} actions={<RangeTabs base="/admin/analytics" days={days} labels={{ 7: t("days", { n: 7 }), 30: t("days", { n: 30 }), 90: t("days", { n: 90 }) }} />}>
      <p className="text-sm text-muted-foreground">{t("intro")}</p>
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatTile label={t("visitors")} value={num(ov.visitors)} />
        <StatTile label={t("sessions")} value={num(ov.sessions)} />
        <StatTile label={t("pageviews")} value={num(ov.pageviews)} hint={t("perVisitor", { n: ov.visitors ? (ov.pageviews / ov.visitors).toFixed(1) : "0" })} />
        <StatTile label={t("consented")} value={pct(ov.consentedVisitors, ov.visitors)} hint={t("consentedHint", { n: num(ov.consentedVisitors) })} />
      </div>
      <DailyChart title={t("daily")} days={series} label={(x) => t("dayTooltip", { day: x.day, visitors: num(x.visitors), pageviews: num(x.pageviews) })} />
      <Funnel title={t("funnel")} steps={steps.map((s) => ({ label: t(`steps.${s.step}`), count: s.count }))} />
      <p className="-mt-3 text-xs text-muted-foreground">{t("funnelHint")}</p>
      <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
        {LISTS.map((dim, i) => (
          <BarList key={dim} title={t(`lists.${dim}`)} valueLabel={t("visitors").toLowerCase()} empty={t("empty")} rows={lists[i]!.map((r) => ({ label: r.label, value: r.visitors, sub: `${num(r.pageviews)} ${t("pageviews").toLowerCase()}` }))} />
        ))}
      </div>
      <Card className="overflow-x-auto p-4 sm:p-5">
        <CardTitle className="mb-3 text-base">{t("tournaments")}</CardTitle>
        <table className="w-full min-w-[36rem] text-sm">
          <thead className="text-left text-xs text-muted-foreground">
            <tr>
              <th className="py-2 font-medium">{t("tournament")}</th>
              <th className="py-2 text-right font-medium">{t("pageviews")}</th>
              <th className="py-2 text-right font-medium">{t("visitors")}</th>
              <th className="py-2 text-right font-medium">{t("entries")}</th>
              <th className="py-2 text-right font-medium">{t("conversion")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {perf.map((p) => (
              <tr key={p.id}>
                <td className="py-2"><Link href={`/admin/tournaments/${p.id}`} className="font-medium hover:underline">{p.name}</Link> <span className="text-xs text-muted-foreground">{formatDate(new Date(p.startsAt), locale)}</span></td>
                <td className="py-2 text-right tabular-nums">{num(p.views)}</td>
                <td className="py-2 text-right tabular-nums">{num(p.visitors)}</td>
                <td className="py-2 text-right tabular-nums">{num(p.entries)}</td>
                <td className="py-2 text-right tabular-nums">{pct(p.entries, p.visitors)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted-foreground">{t("tournamentsHint")}</p>
      </Card>
    </PageShell>
  );
}
