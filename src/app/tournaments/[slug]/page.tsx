import { CalendarDays, Map, MapPin, Trophy, Users, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { cache, type ReactNode } from "react";
import { Markdown } from "@/components/markdown";
import { SpotsText } from "@/components/tournaments/tournament-card";
import { PlayerLink } from "@/components/players/player-link";
import { JoinPanel } from "@/components/tournaments/join-panel";
import { StatusBadge } from "@/components/tournaments/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { isPublicStatus } from "@/lib/domain/tournament-status";
import { getEnv } from "@/lib/env";
import { formatDateTime, formatIdr, type Locale } from "@/lib/format";
import { liveVersion } from "@/lib/live-view";
import { confirmedEntrants, getDb, getTournamentBySlug, tournamentResults } from "@/lib/queries";
import { getSession } from "@/lib/session";
import { breadcrumbLd, JsonLd, sportsEventLd } from "@/lib/json-ld";
import { pageMetadata, plainText } from "@/lib/seo";
import type { tournaments } from "@/db/schema";
import { placementFromPlace, resultBonus, storedBonus } from "@/lib/leaderboard";
import { cn } from "@/lib/utils";
import { isAdmin } from "@/lib/master-admin";

type Tournament = typeof tournaments.$inferSelect;

/** Drafts are only visible to admins (for previewing); everyone else gets a 404. */
const load = cache(async (slug: string) => {
  const row = await getTournamentBySlug(slug);
  if (!row) return null;
  if (!isPublicStatus(row.t.status) && !isAdmin((await getSession())?.user)) return null;
  return row;
});

/** "Sabtu, 14 Feb 2026 19.00 · Venue · first words of the description", for search results and previews. */
function metaDescription(t: Tournament, locale: Locale, tr: (key: string) => string) {
  const place = t.isOnline ? tr("online") : (t.venueName ?? tr("venueTba"));
  const fee = t.entryFeeAmount ? formatIdr(t.entryFeeAmount) : tr("free");
  return [formatDateTime(t.startsAt, locale), place, fee, plainText(t.description, 90)].filter(Boolean).join(" · ");
}

export async function generateMetadata({ params }: PageProps<"/tournaments/[slug]">): Promise<Metadata> {
  const row = await load((await params).slug);
  if (!row) return {};
  const { t } = row;
  const locale = (await getLocale()) as Locale;
  const tr = await getTranslations("tournament");
  return pageMetadata({ title: t.name, description: metaDescription(t, locale, tr), path: `/tournaments/${t.slug}`, noindex: t.status === "draft" });
}

function Detail({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    // Only dt and dd may sit in a dl's div, so the icon lives inside the dt (screen readers read the list as pairs).
    <div className="relative pl-8">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        <span aria-hidden className="absolute left-0 top-0.5">{icon}</span>
        {label}
      </dt>
      <dd className="mt-0.5">{children}</dd>
    </div>
  );
}

export default async function TournamentPage({ params }: PageProps<"/tournaments/[slug]">) {
  const row = await load((await params).slug);
  if (!row) notFound();
  const { t, seriesName, seriesSlug, confirmed } = row;
  const tr = await getTranslations("tournament");
  const tp = await getTranslations("placement");
  const locale = (await getLocale()) as Locale;
  const published = Boolean(t.resultsPublishedAt);
  const [entrants, standings, live, env] = await Promise.all([
    confirmedEntrants(t.id),
    published ? tournamentResults(t.id) : Promise.resolve([]),
    liveVersion(await getDb(), t.slug),
    getEnv(),
  ]);

  const description = plainText(t.description, 300) || metaDescription(t, locale, tr);
  const ld = [
    sportsEventLd(env.AUTH_URL, { ...t, description, confirmed, seriesName, seriesSlug }, locale),
    breadcrumbLd(env.AUTH_URL, [
      { name: "Kokoh Masyarakat", path: "/" },
      { name: tr("listTitle"), path: "/tournaments" },
      ...(seriesName && seriesSlug ? [{ name: seriesName, path: `/series/${seriesSlug}` }] : []),
      { name: t.name, path: `/tournaments/${t.slug}` },
    ]),
  ];

  return (
    <article className="mx-auto max-w-5xl space-y-6">
      <JsonLd data={ld} />
      <Link href="/tournaments" className="text-sm text-muted-foreground hover:underline">← {tr("back")}</Link>
      {t.coverImageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={t.coverImageUrl} alt="" className="aspect-[1.91/1] w-full rounded-[var(--radius-card)] object-cover" />
      )}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={t.status} />
          {seriesName && seriesSlug && <Link href={`/series/${seriesSlug}`} className="text-sm text-muted-foreground hover:underline">{seriesName}</Link>}
          {t.format && <span className="skew-panel bg-white/10 px-3 py-0.5 font-cond text-xs font-bold uppercase tracking-wider">{t.format}</span>}
        </div>
        <h1 className="font-display text-4xl leading-[0.95] sm:text-6xl">{t.name}</h1>
        <p className="text-sm text-muted-foreground">{tr("bonusLine", t.bonusPoints)}</p>
        {t.status === "cancelled" && <p role="status" className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-danger">{tr("cancelledNotice")}</p>}
        {live !== null && <Link href={`/tournaments/${t.slug}/live`} className={buttonVariants()}>{(await getTranslations("live"))("link")}</Link>}
      </header>

      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <div className="space-y-6">
          {t.description && (
            <Card>
              <CardTitle className="mb-3">{tr("about")}</CardTitle>
              <Markdown>{t.description}</Markdown>
            </Card>
          )}
          {t.rules && (
            <Card>
              <CardTitle className="mb-3">{tr("rules")}</CardTitle>
              <Markdown>{t.rules}</Markdown>
            </Card>
          )}
          {(published || t.status === "completed") && (
            <Card>
              <CardTitle className="mb-4 flex items-center gap-2"><Trophy aria-hidden className="size-5" />{tr("results")}</CardTitle>
              {standings.length === 0 ? (
                <EmptyState>{tr("resultsPending")}</EmptyState>
              ) : (
                <div className="-mx-5 overflow-x-auto sm:-mx-6">
                  <table className="w-full text-left text-sm sm:min-w-[480px]">
                    <thead className="border-y border-border bg-white/[0.04] font-cond text-xs uppercase tracking-wider text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-5 py-2 sm:px-6">{tr("col.placement")}</th>
                        <th scope="col" className="px-3 py-2">{tr("col.player")}</th>
                        <th scope="col" className="hidden px-3 py-2 text-center sm:table-cell">{tr("col.wld")}</th>
                        <th scope="col" className="hidden px-3 py-2 text-right sm:table-cell">{tr("col.bonus")}</th>
                        <th scope="col" className="px-5 py-2 text-right sm:px-6">{tr("col.finalScore")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {standings.map((s) => {
                        const wld = [s.wins, s.losses, s.noShowLosses].map((n) => n ?? "-").join(" / ");
                        const bonus = storedBonus(s, standings.length) ?? resultBonus(s, t.bonusPoints);
                        return (
                        <tr key={s.displayName} className={cn("transition-colors hover:bg-white/[0.03]", s.place != null && s.place <= 3 && "bg-[linear-gradient(90deg,rgb(225_29_46/0.12),transparent_60%)]")}>
                          <td className="whitespace-nowrap px-5 py-2.5 sm:px-6"><span className={cn("inline-block -skew-x-12 rounded-sm px-2 py-0.5 font-cond text-xs font-bold uppercase tracking-wider", s.place != null && s.place <= 3 ? `metal-${s.place}` : "bg-white/10")}>{tp(s.placement ?? placementFromPlace(s.place))}</span></td>
                          <td className="px-3 py-2">
                            <PlayerLink displayName={s.displayName} deleted={Boolean(s.deleted)} />
                            {/* Phones fold W / L / WO and bonus under the name so the final score always fits. */}
                            <span className="block text-xs tabular-nums text-muted-foreground sm:hidden">{tr("col.wldShort", { w: s.wins ?? "-", l: s.losses ?? "-", wo: s.noShowLosses ?? "-" })} · {tr("col.bonus")} {bonus}</span>
                          </td>
                          <td className="hidden px-3 py-2 text-center tabular-nums text-muted-foreground sm:table-cell">{wld}</td>
                          <td className="hidden px-3 py-2 text-right tabular-nums text-muted-foreground sm:table-cell">{bonus}</td>
                          <td className="px-5 py-2 text-right font-cond text-lg font-bold tabular-nums sm:px-6">{s.pointsAwarded?.toLocaleString("en-US") ?? "-"}</td>
                        </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>
          )}
          <Card>
            <CardTitle className="mb-4">{tr("entrants", { count: entrants.length })}</CardTitle>
            {entrants.length === 0 ? (
              <EmptyState>{tr("entrantsEmpty")}</EmptyState>
            ) : (
              <ul className="grid gap-2 sm:grid-cols-2">
                {entrants.map((e) => (
                  <li key={e.displayName} className="flex items-center gap-2 text-sm">
                    {e.image ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={e.image} alt="" width={28} height={28} className="size-7 rounded-full object-cover" />
                    ) : (
                      <span aria-hidden className="flex size-7 items-center justify-center rounded-full bg-muted text-xs font-bold">{e.displayName.slice(0, 1).toUpperCase()}</span>
                    )}
                    <PlayerLink displayName={e.displayName} />
                    {e.city && <span className="text-muted-foreground">· {e.city}</span>}
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>

        <aside className="space-y-6 lg:sticky lg:top-4">
          <Card>
            <dl className="space-y-4">
              <Detail icon={<CalendarDays className="size-5" />} label={tr("when")}>
                {formatDateTime(t.startsAt, locale)}
                {t.endsAt && <span className="block text-sm text-muted-foreground">{tr("ends", { date: formatDateTime(t.endsAt, locale) })}</span>}
              </Detail>
              <Detail icon={<MapPin className="size-5" />} label={tr("where")}>
                {t.isOnline ? tr("online") : (t.venueName ?? tr("venueTba"))}
                {!t.isOnline && t.venueAddress && <span className="block whitespace-pre-line text-sm text-muted-foreground">{t.venueAddress}</span>}
                {!t.isOnline && t.venueMapUrl && (
                  <a href={t.venueMapUrl} target="_blank" rel="noopener noreferrer nofollow" className="mt-1 inline-flex items-center gap-1 text-sm text-brand hover:underline">
                    <Map aria-hidden className="size-4" />{tr("openMap")}
                  </a>
                )}
              </Detail>
              {t.format && <Detail icon={<Trophy className="size-5" />} label={tr("format")}>{t.format}</Detail>}
              <Detail icon={<Users className="size-5" />} label={tr("capacity")}>
                <SpotsText confirmed={confirmed} capacity={t.capacity} />
                {t.capacity && <span className="block text-sm text-muted-foreground">{t.waitlistEnabled ? tr("waitlist") : tr("noWaitlist")}</span>}
              </Detail>
              <Detail icon={<Wallet className="size-5" />} label={tr("entryFee")}>
                {t.entryFeeAmount ? formatIdr(t.entryFeeAmount) : tr("free")}
                {t.entryFeeNotes && <span className="block whitespace-pre-line text-sm text-muted-foreground">{t.entryFeeNotes}</span>}
              </Detail>
            </dl>
          </Card>
          {t.status !== "completed" && t.status !== "cancelled" && <JoinPanel t={t} confirmed={confirmed} locale={locale} />}
        </aside>
      </div>
    </article>
  );
}
