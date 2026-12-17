import { CalendarDays, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { Avatar } from "@/components/players/player-link";
import { CountUp, Countdown, FlipCard, Tilt } from "@/components/arena/motion";
import { LeaderboardTable } from "@/components/leaderboard/leaderboard-table";
import { SpotsText, TournamentCard } from "@/components/tournaments/tournament-card";
import { StatusBadge } from "@/components/tournaments/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { formatDate, formatDateTime, type Locale } from "@/lib/format";
import { activeSponsors, latestResultTournaments, listPublicTournaments, podium, seriesTournaments } from "@/lib/queries";
import { getEnv } from "@/lib/env";
import { JsonLd, organizationLd, websiteLd } from "@/lib/json-ld";
import { pageMetadata, plainText, seriesBlurb } from "@/lib/seo";
import { getSession } from "@/lib/session";
import { getSetting } from "@/lib/settings";
import { currentSeries, getLeaderboard } from "@/lib/standings";

export async function generateMetadata(): Promise<Metadata> {
  const [m, env] = await Promise.all([getTranslations("meta"), getEnv()]);
  // Google Search Console's HTML tag verification only needs to be on the home page.
  const gsc = await getSetting(env.DB, "searchConsole");
  return {
    ...(await pageMetadata({ title: m("homeTitle"), absoluteTitle: true, description: m("description"), path: "/" })),
    ...(gsc.verification ? { verification: { google: gsc.verification } } : {}),
  };
}

export default async function HomePage() {
  const t = await getTranslations("home");
  const tt = await getTranslations("tournament");
  const locale = (await getLocale()) as Locale;
  const ts = await getTranslations("series");
  const tj = await getTranslations("join");
  const former = (await getTranslations("player"))("former");
  // Anonymised players show as "Former player", never as their placeholder handle.
  const nameOf = (p: { displayName: string; deleted: boolean }) => (p.deleted ? former : p.displayName);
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

  const top3 = board.slice(0, 3);
  // Podium order on stage and result cards: 2nd, 1st, 3rd.
  const stageOrder = [1, 0, 2].map((i) => top3[i]).filter((r) => r !== undefined);
  const placeHeight: Record<number, string> = { 1: "h-28 sm:h-32", 2: "h-20 sm:h-24", 3: "h-14 sm:h-16" };
  const ticker = [
    board[0] && t("leader", { name: nameOf(board[0]), points: board[0].total.toLocaleString("en-US") }),
    ...latest.map((l, i) => {
      const winner = podiums[i]?.find((p) => p.place === 1);
      return winner && t("resultLine", { tournament: l.name, name: nameOf(winner) });
    }),
    ...open.map((o) => t("openLine", { tournament: o.name })),
  ].filter((x): x is string => Boolean(x));

  return (
    <div className="space-y-16">
      <JsonLd data={ld} />

      {ticker.length > 0 && (
        <div className="bleed -mt-8 flex overflow-hidden border-b border-brand/40 bg-brand/10">
          <span className="z-10 flex shrink-0 items-center gap-2 bg-brand px-4 py-2 font-cond text-sm font-bold uppercase tracking-widest text-white">
            <span aria-hidden className="live-dot size-2 rounded-full bg-white" />{t("live")}
          </span>
          <div className="flex min-w-0 flex-1 overflow-hidden">
            {/* Two copies so the scroll loops without a gap; the copy is hidden from screen readers. */}
            <div className="ticker-track flex shrink-0">
              {[0, 1].map((copy) => (
                <ul key={copy} aria-hidden={copy === 1} className="flex shrink-0 items-center">
                  {ticker.map((line) => (
                    <li key={line} className="flex items-center gap-6 whitespace-nowrap px-6 py-2 font-cond text-sm font-semibold uppercase tracking-wider">
                      <span aria-hidden className="text-brand-hover">◆</span>{line}
                    </li>
                  ))}
                </ul>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* overflow-x-clip: the podium's grid floor is wider than a phone screen; unclipped it widens the whole page. */}
      <section id="league" aria-labelledby="league-title" className="overflow-x-clip">
        {current ? (
          <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
            <div className="space-y-6">
              <div className="flex flex-wrap items-center gap-2 font-cond text-sm font-bold uppercase tracking-wider">
                <span className="skew-panel bg-brand px-4 py-1 text-white">{t("league")}</span>
                <span className="skew-panel bg-white/10 px-4 py-1">{ts(`status.${current.status}`)}</span>
                {(current.season ?? current.seasonYear) && <span className="text-muted-foreground">{ts("season", { year: String(current.season ?? current.seasonYear) })}</span>}
              </div>
              <h1 id="league-title" className="font-display text-5xl leading-[0.95] sm:text-7xl">
                <Link href={`/series/${current.slug}`} className="bg-gradient-to-b from-white to-[#b9bfd0] bg-clip-text text-transparent [text-shadow:0_0_40px_rgb(225_29_46/0.35)] hover:to-white">
                  {current.name}
                </Link>
              </h1>
              {seriesBlurb(current) && <p className="max-w-xl leading-relaxed text-muted-foreground">{plainText(seriesBlurb(current), 280)}</p>}
              <dl className="grid max-w-xl grid-cols-3 gap-3">
                {[
                  [t("leagueTournaments"), leagueEvents.length],
                  [t("leaguePlayed"), leagueEvents.filter((e) => e.resultsPublishedAt).length],
                  [t("leaguePlayers"), board.length],
                ].map(([label, n], i) => (
                  <div key={String(label)} className={`skew-panel flex flex-col-reverse px-5 py-3 ${i === 2 ? "bg-brand/90 text-white" : "bg-white/[0.06] ring-1 ring-white/10"}`}>
                    <dt className={`font-cond text-xs font-semibold uppercase tracking-wider ${i === 2 ? "text-white/80" : "text-muted-foreground"}`}>{label}</dt>
                    <dd className="font-display text-4xl sm:text-5xl"><CountUp value={Number(n)} /></dd>
                  </div>
                ))}
              </dl>
              {current.bestNCount && <p className="text-xs text-muted-foreground">{t("leagueBestOf", { count: current.bestNCount })}</p>}
              <div className="flex flex-wrap gap-3">
                <Link href={`/series/${current.slug}`} className={buttonVariants()}>{t("viewLeague")}</Link>
                {!session && <Link href="/register" className={buttonVariants({ variant: "outline" })}>{t("ctaRegister")}</Link>}
              </div>
            </div>

            {stageOrder.length > 0 && (
              <Tilt className="stage relative h-[400px] select-none sm:h-[460px]">
                <figure aria-label={t("stageTitle")} className="stage-scene relative h-full">
                  <div aria-hidden className="stage-floor absolute -inset-x-1/4 top-[62%] h-[70%]" />
                  <div aria-hidden className="absolute left-1/2 top-[54%] h-24 w-[80%] -translate-x-1/2 rounded-[50%] bg-brand/40 blur-3xl" />
                  <div aria-hidden className="absolute left-1/2 top-0 -translate-x-1/2">
                    <div className="stage-logo flex size-24 items-center justify-center rounded-full bg-white/5 ring-2 ring-brand-hover/70 shadow-[0_0_50px_-5px_var(--color-brand)] sm:size-28">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src="/logo-kokoh.png" alt="" className="h-[78%] w-auto invert" />
                    </div>
                  </div>
                  <ol className="absolute inset-x-0 bottom-[14%] flex items-end justify-center gap-2 sm:gap-4">
                    {stageOrder.map((r) => (
                      <li key={r.userId} className="flex w-[31%] max-w-40 flex-col items-center">
                        <div className={`stage-card relative mb-2 w-full overflow-hidden rounded-md p-[2px] metal-${r.rank}`} style={{ "--delay": `${r.rank * 0.6}s` } as React.CSSProperties}>
                          <div className="relative flex flex-col items-center gap-1 rounded-[5px] bg-[#0d0f16]/95 px-2 pb-3 pt-3 text-center text-foreground">
                            <Avatar image={r.deleted ? null : r.image} name={r.displayName} size={r.rank === 1 ? 52 : 42} />
                            <span className="w-full truncate font-cond text-base font-bold uppercase sm:text-lg">{nameOf(r)}</span>
                            <span className="font-display text-xl text-white sm:text-2xl">{r.total.toLocaleString("en-US")}</span>
                            <span aria-hidden className="sheen pointer-events-none absolute inset-0" />
                          </div>
                        </div>
                        <div aria-hidden className={`flex w-full items-start justify-center rounded-t-sm pt-1 font-display text-4xl metal-${r.rank} ${placeHeight[r.rank] ?? "h-12"}`}>{r.rank}</div>
                      </li>
                    ))}
                  </ol>
                </figure>
              </Tilt>
            )}
          </div>
        ) : (
          <>
            <h1 id="league-title" className="font-display text-5xl">{t.raw("heroTitle") as string}</h1>
            <EmptyState>{t("emptyLeague")}</EmptyState>
          </>
        )}
      </section>

      {current && (
        <section className="reveal space-y-5" aria-labelledby="board-title">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="board-title" className="font-display text-4xl sm:text-5xl">{t("leaderboardTop")}</h2>
            <Link href={`/series/${current.slug}#leaderboard`} className="font-cond text-sm font-bold uppercase tracking-wider text-brand-hover hover:underline">{t("fullLeaderboard")} →</Link>
          </div>
          <Card className="p-0 sm:p-0">
            <div className="px-5 sm:px-6">
              {board.length ? <LeaderboardTable rows={board} limit={10} compact /> : <div className="py-5"><EmptyState>{t("emptyLeaderboard")}</EmptyState></div>}
            </div>
          </Card>
        </section>
      )}

      {sponsorGroups.map((g) => (
        <section key={g.key} className="reveal space-y-5" aria-labelledby={`${g.key}-title`}>
          <h2 id={`${g.key}-title`} className="font-display text-3xl sm:text-4xl">{t(g.key)}</h2>
          <ul className="flex flex-wrap items-center gap-4">
            {g.items.map((sp) => {
              const inner = sp.logoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={sp.logoUrl} alt={sp.name} loading="lazy" className="h-full w-full rounded-sm bg-white object-contain p-2" />
              ) : (
                <span className="text-center font-display text-xl leading-tight sm:text-2xl">{sp.name}</span>
              );
              const box = `relative flex ${logoBox[sp.weight] ?? logoBox[2]} items-center justify-center overflow-hidden rounded-md border border-border bg-gradient-to-br from-white/[0.08] to-white/[0.02] p-3`;
              return (
                <li key={sp.id}>
                  {sp.websiteUrl ? (
                    <a href={sp.websiteUrl} target="_blank" rel="sponsored noopener noreferrer" className={`${box} transition hover:-translate-y-1 hover:border-brand-hover hover:shadow-[0_10px_40px_-12px_var(--color-brand)]`}>{inner}</a>
                  ) : (
                    <div className={box}>{inner}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <section className="reveal space-y-5" aria-labelledby="results-title">
        <h2 id="results-title" className="font-display text-4xl sm:text-5xl">{t("latestResults")}</h2>
        {latest.length === 0 ? (
          <EmptyState>{t("emptyResults")}</EmptyState>
        ) : (
          <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
            {latest.map((l, i) => {
              const byPlace = [2, 1, 3].map((place) => ({ place, people: (podiums[i] ?? []).filter((p) => p.place === place) })).filter((b) => b.people.length > 0);
              return (
                <FlipCard key={l.id} showLabel={t("details")} hideLabel={t("backToPodium")}
                  front={
                <Card className="group relative flex h-full flex-col gap-4 overflow-hidden transition hover:-translate-y-1 hover:border-brand-hover/60">
                  <div>
                    <p className="font-cond text-xs font-semibold uppercase tracking-wider text-muted-foreground">{[formatDate(l.startsAt, locale), l.format].filter(Boolean).join(" · ")}</p>
                    <h3 className="mt-1 font-cond text-2xl font-bold uppercase leading-tight">
                      <Link href={`/tournaments/${l.slug}`} className="after:absolute after:inset-0">{l.name}</Link>
                    </h3>
                  </div>
                  <ol className="flex items-end gap-2">
                    {byPlace.map((b, j) => (
                      <li key={b.place} className="flex min-w-0 flex-1 flex-col items-center gap-1 text-center">
                        <span className={`w-full truncate font-cond font-bold uppercase ${b.place === 1 ? "text-lg" : "text-sm"}`}>{b.people.map(nameOf).join(" / ")}</span>
                        {b.people[0]?.points != null && <span className="text-xs tabular-nums text-muted-foreground">{t("pts", { points: b.people[0].points.toLocaleString("en-US") })}</span>}
                        <span aria-hidden className={`podium-bar flex w-full items-start justify-center rounded-t-sm pt-1 font-display text-2xl metal-${b.place} ${b.place === 1 ? "h-20" : b.place === 2 ? "h-14" : "h-10"}`} style={{ "--delay": `${j * 0.12}s` } as React.CSSProperties}>{b.place}</span>
                        <span className="sr-only">{b.place}</span>
                      </li>
                    ))}
                  </ol>
                  <span className="mt-auto font-cond text-sm font-bold uppercase tracking-wider text-brand-hover group-hover:underline">{t("viewResults")} →</span>
                </Card>
                  }
                  back={<Card className="flex h-full flex-col gap-3">
                      <h3 className="font-cond text-2xl font-bold uppercase leading-tight">{l.name}</h3>
                      <dl className="grid grid-cols-2 gap-3 text-sm">
                        <div><dt className="font-cond text-xs uppercase tracking-wider text-muted-foreground">{tt("when")}</dt><dd>{formatDate(l.startsAt, locale)}</dd></div>
                        <div><dt className="font-cond text-xs uppercase tracking-wider text-muted-foreground">{t("players")}</dt><dd className="font-display text-2xl">{l.confirmed}</dd></div>
                        <div><dt className="font-cond text-xs uppercase tracking-wider text-muted-foreground">{tt("where")}</dt><dd>{l.isOnline ? tt("online") : (l.venueName ?? tt("venueTba"))}</dd></div>
                        {l.format && <div><dt className="font-cond text-xs uppercase tracking-wider text-muted-foreground">{tt("format")}</dt><dd>{l.format}</dd></div>}
                      </dl>
                      <Link href={`/tournaments/${l.slug}`} className="mt-auto font-cond text-sm font-bold uppercase tracking-wider text-brand-hover hover:underline">{t("viewResults")} →</Link>
                    </Card>}
                />
              );
            })}
          </div>
        )}
      </section>

      <div className="reveal grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
        <section aria-labelledby="next-title" className="relative overflow-hidden rounded-[var(--radius-card)] border border-brand/50 bg-gradient-to-br from-brand/25 via-surface to-surface p-5 sm:p-6">
          <h2 id="next-title" className="font-cond text-xl font-bold uppercase tracking-wider text-brand-hover">{t("nextTournament")}</h2>
          {next ? (
            <div className="mt-3 space-y-4">
              <StatusBadge status={next.status} />
              <h3 className="font-display text-3xl leading-tight sm:text-4xl"><Link href={`/tournaments/${next.slug}`} className="hover:text-brand-hover">{next.name}</Link></h3>
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><CalendarDays aria-hidden className="size-4" />{formatDateTime(next.startsAt, locale)}</p>
              <p className="flex items-center gap-2 text-sm text-muted-foreground"><MapPin aria-hidden className="size-4" />{next.isOnline ? tt("online") : (next.venueName ?? tt("venueTba"))}</p>
              {next.format && <p className="font-cond font-semibold uppercase tracking-wide">{next.format}</p>}
              <div>
                <p className="mb-2 font-cond text-xs font-semibold uppercase tracking-widest text-muted-foreground">{t("startsIn")}</p>
                <Countdown to={new Date(next.startsAt).toISOString()} labels={[t("days"), t("hours"), t("minutes"), t("seconds")]} />
              </div>
              {next.capacity ? (
                <div className="space-y-1.5">
                  <div className="h-2 overflow-hidden rounded-full bg-white/10">
                    <div className="h-full rounded-full bg-gradient-to-r from-brand to-brand-hover" style={{ width: `${Math.min(100, (next.confirmed / next.capacity) * 100)}%` }} />
                  </div>
                  <p className="text-sm"><SpotsText confirmed={next.confirmed} capacity={next.capacity} /></p>
                </div>
              ) : (
                <p className="text-sm"><SpotsText confirmed={next.confirmed} capacity={next.capacity} /></p>
              )}
              <Link href={`/tournaments/${next.slug}`} className={buttonVariants()}>{next.status === "registration_open" ? tj("join") : tj("title")}</Link>
            </div>
          ) : (
            <div className="mt-3"><EmptyState>{t("emptyNext")}</EmptyState></div>
          )}
        </section>
        <section className="space-y-5" aria-labelledby="open-title">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <h2 id="open-title" className="font-display text-3xl sm:text-4xl">{t("openRegistrations")}</h2>
            <Link href="/tournaments" className="font-cond text-sm font-bold uppercase tracking-wider text-brand-hover hover:underline">{t("seeAll")} →</Link>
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
