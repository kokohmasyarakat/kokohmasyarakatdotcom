import { CalendarDays, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { LeaderboardTable } from "@/components/leaderboard/leaderboard-table";
import { SpotsText, TournamentCard } from "@/components/tournaments/tournament-card";
import { StatusBadge } from "@/components/tournaments/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { formatDate, formatDateTime, type Locale } from "@/lib/format";
import { latestResultTournaments, listPublicTournaments, podium } from "@/lib/queries";
import { getEnv } from "@/lib/env";
import { JsonLd, organizationLd, websiteLd } from "@/lib/json-ld";
import { pageMetadata } from "@/lib/seo";
import { getSession } from "@/lib/session";
import { currentSeries, getLeaderboard } from "@/lib/standings";

export async function generateMetadata(): Promise<Metadata> {
  const m = await getTranslations("meta");
  return pageMetadata({ title: m("homeTitle"), absoluteTitle: true, description: m("description"), path: "/" });
}

export default async function HomePage() {
  const t = await getTranslations("home");
  const tt = await getTranslations("tournament");
  const locale = (await getLocale()) as Locale;
  const [session, upcoming, open, latest, current] = await Promise.all([
    getSession(),
    listPublicTournaments({ filter: "upcoming", limit: 1 }),
    listPublicTournaments({ filter: "open", limit: 4 }),
    latestResultTournaments(3),
    currentSeries(),
  ]);
  const board = current ? await getLeaderboard(current.id) : [];
  const next = upcoming[0];
  const podiums = await Promise.all(latest.map((l) => podium(l.id)));
  const [env, m] = await Promise.all([getEnv(), getTranslations("meta")]);
  const ld = [organizationLd(env.AUTH_URL), websiteLd(env.AUTH_URL, m("description"), locale)];

  return (
    <div className="space-y-8">
      <JsonLd data={ld} />
      <section className="rounded-[var(--radius-card)] bg-foreground px-6 py-10 text-white sm:px-10 sm:py-14">
        <h1 className="max-w-xl text-3xl font-bold leading-tight sm:text-4xl">{t("heroTitle")}</h1>
        <p className="mt-3 max-w-xl text-stone-300">{t("heroBody")}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/tournaments" className={buttonVariants({ variant: session ? "primary" : "outline", className: session ? "" : "border-white/30 bg-transparent text-white hover:bg-white/10" })}>{t("ctaBrowse")}</Link>
          {!session && <Link href="/register" className={buttonVariants()}>{t("ctaRegister")}</Link>}
        </div>
      </section>

      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardTitle className="mb-4">{t("nextTournament")}</CardTitle>
          {next ? (
            <div className="space-y-3">
              <StatusBadge status={next.status} />
              <h3 className="text-xl font-bold"><Link href={`/tournaments/${next.slug}`} className="hover:underline">{next.name}</Link></h3>
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarDays aria-hidden className="size-4" />{formatDateTime(next.startsAt, locale)}</p>
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin aria-hidden className="size-4" />{next.isOnline ? tt("online") : (next.venueName ?? tt("venueTba"))}</p>
              <p className="text-sm"><SpotsText confirmed={next.confirmed} capacity={next.capacity} /></p>
            </div>
          ) : (
            <EmptyState>{t("emptyNext")}</EmptyState>
          )}
        </Card>
        <Card>
          <CardTitle className="mb-4">{t("latestResults")}</CardTitle>
          {latest.length === 0 ? (
            <EmptyState>{t("emptyResults")}</EmptyState>
          ) : (
            <ul className="divide-y divide-border">
              {latest.map((l, i) => (
                <li key={l.id} className="py-3 first:pt-0">
                  <Link href={`/tournaments/${l.slug}`} className="font-semibold hover:underline">{l.name}</Link>
                  <p className="text-xs text-muted-foreground">{formatDate(l.startsAt, locale)}</p>
                  <p className="mt-1 text-sm">{(podiums[i] ?? []).map((p) => `${p.place}. ${p.displayName}`).join("  ·  ")}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <section className="space-y-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-xl font-semibold">{t("openRegistrations")}</h2>
          <Link href="/tournaments" className="text-sm font-medium text-brand hover:underline">{t("seeAll")}</Link>
        </div>
        {open.length === 0 ? (
          <EmptyState>{t("emptyOpen")}</EmptyState>
        ) : (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {open.map((item) => <TournamentCard key={item.id} item={item} />)}
          </div>
        )}
      </section>

      <Card>
        <div className="mb-4 flex items-center justify-between gap-3">
          <CardTitle>{current ? t("leaderboardTopOf", { series: current.name }) : t("leaderboardTop")}</CardTitle>
          {current && <Link href={`/series/${current.slug}#leaderboard`} className="text-sm font-medium text-brand hover:underline">{t("fullLeaderboard")}</Link>}
        </div>
        {current ? <LeaderboardTable rows={board} limit={10} compact /> : <EmptyState>{t("emptyLeaderboard")}</EmptyState>}
      </Card>
    </div>
  );
}
