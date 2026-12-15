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
import { activeSponsors, latestResultTournaments, listPublicTournaments, podium, seriesTournaments } from "@/lib/queries";
import { getEnv } from "@/lib/env";
import { JsonLd, organizationLd, websiteLd } from "@/lib/json-ld";
import { pageMetadata, plainText } from "@/lib/seo";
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
  const ts = await getTranslations("series");
  const [session, upcoming, open, latest, current, sponsorList] = await Promise.all([
    getSession(),
    listPublicTournaments({ filter: "upcoming", limit: 1 }),
    listPublicTournaments({ filter: "open", limit: 4 }),
    latestResultTournaments(3),
    currentSeries(),
    activeSponsors(),
  ]);
  const [board, leagueEvents] = current ? await Promise.all([getLeaderboard(current.id), seriesTournaments(current.id)]) : [[], []];
  const next = upcoming[0];
  const podiums = await Promise.all(latest.map((l) => podium(l.id)));
  const [env, m] = await Promise.all([getEnv(), getTranslations("meta")]);
  const ld = [organizationLd(env.AUTH_URL), websiteLd(env.AUTH_URL, m("description"), locale)];

  return (
    <div className="space-y-8">
      <JsonLd data={ld} />
      <section className="rounded-[var(--radius-card)] bg-foreground px-6 py-10 text-white sm:px-10 sm:py-14">
        <h1 className="max-w-xl text-3xl font-bold leading-tight sm:text-4xl">{t.raw("heroTitle") as string}</h1>
        <p className="mt-3 max-w-xl whitespace-pre-line text-stone-300">{t.raw("heroBody") as string}</p>
        <div className="mt-6 flex flex-wrap gap-3">
          <Link href="/tournaments" className={buttonVariants({ variant: session ? "primary" : "outline", className: session ? "" : "border-white/30 bg-transparent text-white hover:bg-white/10" })}>{t("ctaBrowse")}</Link>
          {!session && <Link href="/register" className={buttonVariants()}>{t("ctaRegister")}</Link>}
        </div>
      </section>


      <section id="league" className="space-y-4" aria-labelledby="league-title">
        <div className="flex items-center justify-between gap-3">
          <h2 id="league-title" className="text-xl font-semibold">{t("league")}</h2>
          {current && <Link href={`/series/${current.slug}`} className="text-sm font-medium text-brand hover:underline">{t("viewLeague")}</Link>}
        </div>
        {current ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <Card className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="rounded-full bg-muted px-2.5 py-0.5 font-semibold text-foreground">{ts(`status.${current.status}`)}</span>
                {current.seasonYear && <span>{ts("season", { year: current.seasonYear })}</span>}
              </div>
              <h3 className="text-2xl font-bold"><Link href={`/series/${current.slug}`} className="hover:underline">{current.name}</Link></h3>
              {current.description && <p className="text-sm leading-relaxed text-muted-foreground">{plainText(current.description, 280)}</p>}
              <dl className="grid grid-cols-2 gap-3 pt-2">
                <div className="rounded-lg bg-muted p-3"><dt className="text-xs text-muted-foreground">{t("leagueTournaments")}</dt><dd className="text-2xl font-bold">{leagueEvents.length}</dd></div>
                <div className="rounded-lg bg-muted p-3"><dt className="text-xs text-muted-foreground">{t("leaguePlayers")}</dt><dd className="text-2xl font-bold">{board.length}</dd></div>
              </dl>
            </Card>
            <Card>
              <div className="mb-4 flex items-center justify-between gap-3">
                <CardTitle>{t("leaderboardTop")}</CardTitle>
                <Link href={`/series/${current.slug}#leaderboard`} className="text-sm font-medium text-brand hover:underline">{t("fullLeaderboard")}</Link>
              </div>
              {board.length ? <LeaderboardTable rows={board} limit={10} compact /> : <EmptyState>{t("emptyLeaderboard")}</EmptyState>}
            </Card>
          </div>
        ) : (
          <EmptyState>{t("emptyLeague")}</EmptyState>
        )}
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

      {sponsorList.length > 0 && (
        <section className="space-y-4" aria-labelledby="sponsors-title">
          <h2 id="sponsors-title" className="text-xl font-semibold">{t("sponsors")}</h2>
          <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            {sponsorList.map((sp) => {
              const inner = sp.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sp.logoUrl} alt={sp.name} loading="lazy" className="h-16 w-full object-contain" />
              ) : (
                <span className="text-center font-semibold">{sp.name}</span>
              );
              const box = "flex h-24 items-center justify-center rounded-[var(--radius-card)] border border-border bg-white p-4";
              return (
                <li key={sp.id}>
                  {sp.websiteUrl ? (
                    <a href={sp.websiteUrl} target="_blank" rel="sponsored noopener noreferrer" className={`${box} transition hover:border-foreground/40`}>{inner}</a>
                  ) : (
                    <div className={box}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </div>
  );
}
