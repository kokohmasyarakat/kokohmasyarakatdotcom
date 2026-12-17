import { CalendarDays, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { LeaderboardTable, MEDAL } from "@/components/leaderboard/leaderboard-table";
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
import { getSetting } from "@/lib/settings";
import { currentSeries, getLeaderboard } from "@/lib/standings";

export async function generateMetadata(): Promise<Metadata> {
  const [m, env] = await Promise.all([getTranslations("meta"), getEnv()]);
  // Google Search Console's HTML tag verification only needs to be on the home page.
  const gsc = await getSetting(env.DB, "searchConsole");
  return {
    ...pageMetadata({ title: m("homeTitle"), absoluteTitle: true, description: m("description"), path: "/" }),
    ...(gsc.verification ? { verification: { google: gsc.verification } } : {}),
  };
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
  const seo = await getSetting(env.DB, "seo");
  const ld = [organizationLd(env.AUTH_URL, { sameAs: seo.sameAs, email: seo.contactEmail }), websiteLd(env.AUTH_URL, m("description"), locale)];

  const sponsorGroups = [
    { key: "sponsors", items: sponsorList.filter((sp) => sp.level !== "partner") },
    { key: "partners", items: sponsorList.filter((sp) => sp.level === "partner") },
  ].filter((g) => g.items.length > 0);
  // Logo box size follows the sponsor's weight (1 smallest, 5 largest).
  const logoBox: Record<number, string> = { 1: "h-16 w-28", 2: "h-20 w-36", 3: "h-24 w-44", 4: "h-28 w-56", 5: "h-36 w-72" };

  return (
    <div className="space-y-10">
      <JsonLd data={ld} />

      <section id="league" className="space-y-4" aria-labelledby="league-title">
        {current ? (
          <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
            <div className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="rounded-full bg-brand px-2.5 py-0.5 font-semibold text-white">{t("league")}</span>
                <span className="rounded-full bg-muted px-2.5 py-0.5 font-semibold text-foreground">{ts(`status.${current.status}`)}</span>
                {(current.season ?? current.seasonYear) && <span>{ts("season", { year: String(current.season ?? current.seasonYear) })}</span>}
              </div>
              <h1 id="league-title" className="text-3xl font-bold leading-tight sm:text-4xl">
                <Link href={`/series/${current.slug}`} className="hover:underline">{current.name}</Link>
              </h1>
              {current.description && <p className="text-sm leading-relaxed text-muted-foreground">{plainText(current.description, 280)}</p>}
              <dl className="grid grid-cols-3 gap-3">
                <div className="rounded-lg bg-muted p-3"><dt className="text-xs text-muted-foreground">{t("leagueTournaments")}</dt><dd className="text-2xl font-bold">{leagueEvents.length}</dd></div>
                <div className="rounded-lg bg-muted p-3"><dt className="text-xs text-muted-foreground">{t("leaguePlayed")}</dt><dd className="text-2xl font-bold">{leagueEvents.filter((e) => e.resultsPublishedAt).length}</dd></div>
                <div className="rounded-lg bg-muted p-3"><dt className="text-xs text-muted-foreground">{t("leaguePlayers")}</dt><dd className="text-2xl font-bold">{board.length}</dd></div>
              </dl>
              {current.bestNCount && <p className="text-xs text-muted-foreground">{t("leagueBestOf", { count: current.bestNCount })}</p>}
              <div className="flex flex-wrap gap-3">
                <Link href={`/series/${current.slug}`} className={buttonVariants({ size: "sm" })}>{t("viewLeague")}</Link>
                {!session && <Link href="/register" className={buttonVariants({ variant: "outline", size: "sm" })}>{t("ctaRegister")}</Link>}
              </div>
            </div>
            <Card>
              <div className="mb-4 flex items-center justify-between gap-3">
                <CardTitle>{t("leaderboardTop")}</CardTitle>
                <Link href={`/series/${current.slug}#leaderboard`} className="text-sm font-medium text-brand hover:underline">{t("fullLeaderboard")}</Link>
              </div>
              {board.length ? <LeaderboardTable rows={board} limit={10} compact /> : <EmptyState>{t("emptyLeaderboard")}</EmptyState>}
            </Card>
          </div>
        ) : (
          <>
            <h1 id="league-title" className="text-3xl font-bold">{t.raw("heroTitle") as string}</h1>
            <EmptyState>{t("emptyLeague")}</EmptyState>
          </>
        )}
      </section>

      {sponsorGroups.map((g) => (
        <section key={g.key} className="space-y-4" aria-labelledby={`${g.key}-title`}>
          <h2 id={`${g.key}-title`} className="text-xl font-semibold">{t(g.key)}</h2>
          <ul className="flex flex-wrap items-center gap-4">
            {g.items.map((sp) => {
              const inner = sp.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sp.logoUrl} alt={sp.name} loading="lazy" className="h-full w-full object-contain" />
              ) : (
                <span className="text-center font-semibold">{sp.name}</span>
              );
              const box = `flex ${logoBox[sp.weight] ?? logoBox[2]} items-center justify-center rounded-[var(--radius-card)] border border-border bg-white p-3`;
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
      ))}

      <section className="space-y-4" aria-labelledby="results-title">
        <h2 id="results-title" className="text-xl font-semibold">{t("latestResults")}</h2>
        {latest.length === 0 ? (
          <EmptyState>{t("emptyResults")}</EmptyState>
        ) : (
          <div className="grid gap-4 md:grid-cols-3">
            {latest.map((l, i) => (
              <Card key={l.id} className="relative flex flex-col gap-3">
                <div>
                  <h3 className="text-lg font-bold leading-snug">
                    <Link href={`/tournaments/${l.slug}`} className="after:absolute after:inset-0 hover:underline">{l.name}</Link>
                  </h3>
                  <p className="text-xs text-muted-foreground">{[formatDate(l.startsAt, locale), l.format].filter(Boolean).join(" · ")}</p>
                </div>
                <ol className="space-y-2">
                  {(podiums[i] ?? []).map((p) => (
                    <li key={`${p.place}-${p.displayName}`} className="flex items-center gap-3">
                      <span className={`inline-flex size-8 shrink-0 items-center justify-center rounded-full font-bold ${MEDAL[p.place] ?? "bg-muted"}`}>{p.place}</span>
                      <span className={p.place === 1 ? "text-lg font-bold" : "font-semibold"}>{p.displayName}</span>
                      {p.points != null && <span className="ml-auto text-sm tabular-nums text-muted-foreground">{t("pts", { points: p.points })}</span>}
                    </li>
                  ))}
                </ol>
                <span className="mt-auto text-sm font-medium text-brand">{t("viewResults")}</span>
              </Card>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
        <Card>
          <CardTitle className="mb-4">{t("nextTournament")}</CardTitle>
          {next ? (
            <div className="space-y-3">
              <StatusBadge status={next.status} />
              <h3 className="text-xl font-bold"><Link href={`/tournaments/${next.slug}`} className="hover:underline">{next.name}</Link></h3>
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarDays aria-hidden className="size-4" />{formatDateTime(next.startsAt, locale)}</p>
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin aria-hidden className="size-4" />{next.isOnline ? tt("online") : (next.venueName ?? tt("venueTba"))}</p>
              {next.format && <p className="text-sm font-medium">{next.format}</p>}
              <p className="text-sm"><SpotsText confirmed={next.confirmed} capacity={next.capacity} /></p>
            </div>
          ) : (
            <EmptyState>{t("emptyNext")}</EmptyState>
          )}
        </Card>
        <section className="space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">{t("openRegistrations")}</h2>
            <Link href="/tournaments" className="text-sm font-medium text-brand hover:underline">{t("seeAll")}</Link>
          </div>
          {open.length === 0 ? (
            <EmptyState>{t("emptyOpen")}</EmptyState>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {open.slice(0, 2).map((item) => <TournamentCard key={item.id} item={item} />)}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
