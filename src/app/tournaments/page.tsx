import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { TournamentCard } from "@/components/tournaments/tournament-card";
import { EmptyState } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { listPublicSeries, listPublicTournaments, TOURNAMENT_FILTERS, type TournamentFilter } from "@/lib/queries";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("tournament");
  return { title: t("listTitle"), description: t("listIntro"), alternates: { canonical: "/tournaments" } };
}

export default async function TournamentsPage({ searchParams }: PageProps<"/tournaments">) {
  const t = await getTranslations("tournament");
  const sp = await searchParams;
  const filter: TournamentFilter = TOURNAMENT_FILTERS.includes(sp.filter as TournamentFilter) ? (sp.filter as TournamentFilter) : "upcoming";
  const allSeries = await listPublicSeries();
  const selected = allSeries.find((s) => s.slug === sp.series);
  const items = await listPublicTournaments({ filter, seriesId: selected?.id });

  const href = (f: TournamentFilter, s?: string) => {
    const q = new URLSearchParams({ filter: f });
    if (s) q.set("series", s);
    return `/tournaments?${q}`;
  };

  return (
    <PageShell wide title={t("listTitle")}>
      <p className="-mt-4 text-muted-foreground">{t("listIntro")}</p>
      <nav aria-label={t("filterLabel")} className="flex flex-wrap gap-2">
        {TOURNAMENT_FILTERS.map((f) => (
          <Link
            key={f}
            href={href(f, selected?.slug)}
            aria-current={f === filter ? "page" : undefined}
            className={cn("min-h-9 rounded-full border px-4 py-2 text-sm font-medium", f === filter ? "border-foreground bg-foreground text-white" : "border-border bg-surface hover:bg-muted")}
          >
            {t(`filters.${f}`)}
          </Link>
        ))}
      </nav>
      {allSeries.length > 1 && (
        <nav aria-label={t("seriesLabel")} className="flex flex-wrap gap-2 text-sm">
          <Link href={href(filter)} aria-current={!selected ? "page" : undefined} className={cn("underline-offset-4 hover:underline", !selected && "font-semibold")}>{t("allSeries")}</Link>
          {allSeries.map((s) => (
            <Link key={s.id} href={href(filter, s.slug)} aria-current={selected?.id === s.id ? "page" : undefined} className={cn("underline-offset-4 hover:underline", selected?.id === s.id && "font-semibold")}>{s.name}</Link>
          ))}
        </nav>
      )}
      {items.length === 0 ? (
        <EmptyState>{t(`empty.${filter}`)}</EmptyState>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {items.map((item) => <TournamentCard key={item.id} item={item} />)}
        </div>
      )}
    </PageShell>
  );
}
