import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { cache } from "react";
import { LeaderboardTable } from "@/components/leaderboard/leaderboard-table";
import { Markdown } from "@/components/markdown";
import { PageShell } from "@/components/page";
import { TournamentCard } from "@/components/tournaments/tournament-card";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { pointsBands } from "@/lib/domain/points-table";
import { getSeriesBySlug, seriesTournaments } from "@/lib/queries";
import { getSession } from "@/lib/session";
import { getLeaderboard } from "@/lib/standings";

const load = cache(async (slug: string) => {
  const row = await getSeriesBySlug(slug);
  if (!row) return null;
  if (row.status === "draft" && (await getSession())?.user.role !== "admin") return null;
  return row;
});

export async function generateMetadata({ params }: PageProps<"/series/[slug]">): Promise<Metadata> {
  const row = await load((await params).slug);
  if (!row) return {};
  const description = (row.description ?? "").replace(/[#*_`>\[\]()]/g, " ").replace(/\s+/g, " ").trim().slice(0, 160) || undefined;
  return {
    title: row.name,
    description,
    alternates: { canonical: `/series/${row.slug}` },
    robots: row.status === "draft" ? { index: false } : undefined,
    openGraph: { title: row.name, description, type: "website" },
  };
}

export default async function SeriesPage({ params }: PageProps<"/series/[slug]">) {
  const row = await load((await params).slug);
  if (!row) notFound();
  const t = await getTranslations("series");
  const [items, board] = await Promise.all([seriesTournaments(row.id), getLeaderboard(row.id)]);
  const bands = pointsBands(row.pointsTable);

  return (
    <PageShell wide title={row.name}>
      <p className="-mt-4 flex flex-wrap gap-2 text-sm text-muted-foreground">
        <span className="rounded-full bg-surface px-2.5 py-0.5 font-semibold ring-1 ring-border">{t(`status.${row.status}`)}</span>
        {row.seasonYear && <span>{t("season", { year: row.seasonYear })}</span>}
      </p>
      {row.description && (
        <Card>
          <Markdown>{row.description}</Markdown>
        </Card>
      )}
      <section className="space-y-4">
        <h2 className="text-xl font-semibold">{t("tournaments")}</h2>
        {items.length === 0 ? (
          <EmptyState>{t("tournamentsEmpty")}</EmptyState>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {items.map((item) => <TournamentCard key={item.id} item={item} hideSeries />)}
          </div>
        )}
      </section>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <Card id="leaderboard">
          <CardTitle className="mb-1">{t("leaderboard")}</CardTitle>
          {row.countingRule === "best_n" && row.bestNCount ? <p className="mb-4 text-sm text-muted-foreground">{t("countBest", { count: row.bestNCount })}</p> : <div className="mb-3" />}
          <LeaderboardTable rows={board} />
        </Card>
        <Card className="space-y-4">
          <CardTitle>{t("pointsTitle")}</CardTitle>
          <ul className="space-y-1 text-sm">
            {bands.map((b) => (
              <li key={b.from} className="flex justify-between gap-4 border-b border-border py-1.5 last:border-0">
                <span>{b.from === b.to ? t("place", { place: b.from, points: b.points }) : t("band", { from: b.from, to: b.to, points: b.points })}</span>
              </li>
            ))}
            {row.participationPoints > 0 && <li className="py-1.5">{t("participation", { points: row.participationPoints })}</li>}
          </ul>
          <p className="text-sm">{row.countingRule === "best_n" && row.bestNCount ? t("countBest", { count: row.bestNCount }) : t("countAll")}</p>
          <p className="text-sm text-muted-foreground">{t("multiplierNote")}</p>
          {row.tiebreakers.length > 0 && (
            <div className="text-sm">
              <p>{t("tiebreakTitle")}</p>
              <ol className="ml-5 mt-1 list-decimal">
                {row.tiebreakers.map((tb) => <li key={tb}>{t(`tiebreakers.${tb}`)}</li>)}
              </ol>
            </div>
          )}
        </Card>
      </div>
    </PageShell>
  );
}
