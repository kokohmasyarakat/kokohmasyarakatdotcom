import { CalendarDays, Map, MapPin, Trophy, Users, Wallet } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { cache, type ReactNode } from "react";
import { Markdown } from "@/components/markdown";
import { SpotsText } from "@/components/tournaments/tournament-card";
import { StatusBadge } from "@/components/tournaments/status-badge";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { isPublicStatus } from "@/lib/domain/tournament-status";
import { getEnv } from "@/lib/env";
import { formatDateTime, formatIdr, type Locale } from "@/lib/format";
import { confirmedEntrants, getTournamentBySlug, tournamentResults } from "@/lib/queries";
import { getSession } from "@/lib/session";

/** Drafts are only visible to admins (for previewing); everyone else gets a 404. */
const load = cache(async (slug: string) => {
  const row = await getTournamentBySlug(slug);
  if (!row) return null;
  if (!isPublicStatus(row.t.status) && (await getSession())?.user.role !== "admin") return null;
  return row;
});

const plain = (md: string | null, max = 160) => {
  const text = (md ?? "").replace(/[#*_`>\[\]()!-]/g, " ").replace(/\s+/g, " ").trim();
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
};

export async function generateMetadata({ params }: PageProps<"/tournaments/[slug]">): Promise<Metadata> {
  const row = await load((await params).slug);
  if (!row) return {};
  const { t } = row;
  const locale = (await getLocale()) as Locale;
  const when = formatDateTime(t.startsAt, locale);
  const description = [when, t.isOnline ? "Online" : t.venueName, plain(t.description, 110)].filter(Boolean).join(" · ");
  return {
    title: t.name,
    description,
    alternates: { canonical: `/tournaments/${t.slug}` },
    robots: t.status === "draft" ? { index: false } : undefined,
    openGraph: { title: t.name, description, type: "website", images: t.coverImageUrl ? [{ url: t.coverImageUrl }] : undefined },
    twitter: { card: t.coverImageUrl ? "summary_large_image" : "summary" },
  };
}

function Detail({ icon, label, children }: { icon: ReactNode; label: string; children: ReactNode }) {
  return (
    <div className="flex gap-3">
      <span aria-hidden className="mt-0.5 text-muted-foreground">{icon}</span>
      <div>
        <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{label}</dt>
        <dd className="mt-0.5">{children}</dd>
      </div>
    </div>
  );
}

export default async function TournamentPage({ params }: PageProps<"/tournaments/[slug]">) {
  const row = await load((await params).slug);
  if (!row) notFound();
  const { t, seriesName, seriesSlug, confirmed } = row;
  const tr = await getTranslations("tournament");
  const locale = (await getLocale()) as Locale;
  const published = Boolean(t.resultsPublishedAt);
  const [entrants, standings, env] = await Promise.all([
    confirmedEntrants(t.id),
    published ? tournamentResults(t.id) : Promise.resolve([]),
    getEnv(),
  ]);

  const base = env.AUTH_URL.replace(/\/$/, "");
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "SportsEvent",
    name: t.name,
    url: `${base}/tournaments/${t.slug}`,
    startDate: t.startsAt.toISOString(),
    endDate: t.endsAt?.toISOString(),
    description: plain(t.description, 300) || undefined,
    image: t.coverImageUrl ? new URL(t.coverImageUrl, base).toString() : undefined,
    eventStatus: t.status === "cancelled" ? "https://schema.org/EventCancelled" : "https://schema.org/EventScheduled",
    eventAttendanceMode: t.isOnline ? "https://schema.org/OnlineEventAttendanceMode" : "https://schema.org/OfflineEventAttendanceMode",
    location: t.isOnline
      ? { "@type": "VirtualLocation", url: `${base}/tournaments/${t.slug}` }
      : t.venueName
        ? { "@type": "Place", name: t.venueName, address: t.venueAddress ?? undefined }
        : undefined,
    organizer: { "@type": "Organization", name: "Kokoh Masyarakat", url: base },
    offers: { "@type": "Offer", price: t.entryFeeAmount ?? 0, priceCurrency: "IDR", url: `${base}/tournaments/${t.slug}`, availability: t.status === "registration_open" ? "https://schema.org/InStock" : "https://schema.org/SoldOut" },
  };

  return (
    <article className="mx-auto max-w-5xl space-y-6">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <Link href="/tournaments" className="text-sm text-muted-foreground hover:underline">← {tr("back")}</Link>
      {t.coverImageUrl && (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={t.coverImageUrl} alt="" className="aspect-[1.91/1] w-full rounded-[var(--radius-card)] object-cover" />
      )}
      <header className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge status={t.status} />
          {seriesName && seriesSlug && <Link href={`/series/${seriesSlug}`} className="text-sm text-muted-foreground hover:underline">{seriesName}</Link>}
          {t.pointsMultiplier !== 100 && <span className="rounded-full bg-brand/10 px-2 py-0.5 text-xs font-semibold text-brand">{tr("multiplier", { value: t.pointsMultiplier / 100 })}</span>}
        </div>
        <h1 className="text-3xl font-bold leading-tight sm:text-4xl">{t.name}</h1>
        {t.status === "cancelled" && <p role="status" className="rounded-lg border border-danger/30 bg-danger/5 p-3 text-danger">{tr("cancelledNotice")}</p>}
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
                  <table className="w-full min-w-[480px] text-left text-sm">
                    <thead className="border-y border-border bg-muted text-xs uppercase text-muted-foreground">
                      <tr>
                        <th scope="col" className="px-5 py-2 sm:px-6">{tr("col.place")}</th>
                        <th scope="col" className="px-3 py-2">{tr("col.player")}</th>
                        <th scope="col" className="px-3 py-2 text-center">{tr("col.wld")}</th>
                        <th scope="col" className="px-3 py-2 text-right">{tr("col.score")}</th>
                        <th scope="col" className="px-5 py-2 text-right sm:px-6">{tr("col.points")}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {standings.map((s) => (
                        <tr key={s.displayName}>
                          <td className="px-5 py-2 font-semibold tabular-nums sm:px-6">{s.place}</td>
                          <td className="px-3 py-2">{s.displayName}</td>
                          <td className="px-3 py-2 text-center tabular-nums text-muted-foreground">{[s.wins, s.losses, s.draws].map((n) => n ?? "-").join(" / ")}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{s.score ?? "-"}</td>
                          <td className="px-5 py-2 text-right font-semibold tabular-nums sm:px-6">{s.pointsAwarded ?? "-"}</td>
                        </tr>
                      ))}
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
                    <span className="font-medium">{e.displayName}</span>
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
          <Card className="space-y-2 text-sm">
            <CardTitle>{tr("registration")}</CardTitle>
            {t.registrationOpensAt || t.registrationClosesAt ? (
              <ul className="space-y-1">
                {t.registrationOpensAt && <li>{tr("regOpens", { date: formatDateTime(t.registrationOpensAt, locale) })}</li>}
                {t.registrationClosesAt && <li>{tr("regCloses", { date: formatDateTime(t.registrationClosesAt, locale) })}</li>}
              </ul>
            ) : (
              <p className="text-muted-foreground">{tr("regAnytime")}</p>
            )}
            {t.requiresApproval && <p className="text-muted-foreground">{tr("approval")}</p>}
            {t.status === "registration_open" && <p className="rounded-lg bg-muted p-3">{tr("joinSoon")}</p>}
          </Card>
        </aside>
      </div>
    </article>
  );
}
