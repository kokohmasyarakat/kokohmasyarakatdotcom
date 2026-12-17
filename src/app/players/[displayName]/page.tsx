import { MapPin, Trophy } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { cache } from "react";
import { PageShell } from "@/components/page";
import { Avatar } from "@/components/players/player-link";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { formatDate, type Locale } from "@/lib/format";
import { getPlayer, playerHistory } from "@/lib/queries";
import { getLeaderboard } from "@/lib/standings";
import { getEnv } from "@/lib/env";
import { PLACEMENTS } from "@/db/schema";
import { placementFromPlace } from "@/lib/leaderboard";
import { breadcrumbLd, JsonLd, profilePageLd } from "@/lib/json-ld";
import { pageMetadata } from "@/lib/seo";
import { safeDecode } from "@/lib/utils";

// A malformed escape in the URL is a missing player (404), not a server error.
const load = cache(async (raw: string) => { const name = safeDecode(raw); return name === null ? undefined : getPlayer(name); });
const loadHistory = cache(playerHistory);

async function describe(p: { displayName: string; id: string }) {
  const [m, history] = await Promise.all([getTranslations("meta"), loadHistory(p.id)]);
  return m("playerDescription", { name: p.displayName, events: history.length, wins: history.filter((h) => h.place === 1).length });
}

export async function generateMetadata({ params }: PageProps<"/players/[displayName]">): Promise<Metadata> {
  const p = await load((await params).displayName);
  if (!p) return {};
  return pageMetadata({ title: p.displayName, description: await describe(p), path: `/players/${encodeURIComponent(p.displayName)}`, type: "profile" });
}

/** Public player page (BRIEF 5.1): display name, city, avatar, series standings, history. Never email or phone. */
export default async function PlayerPage({ params }: PageProps<"/players/[displayName]">) {
  const p = await load((await params).displayName);
  if (!p) notFound();
  const t = await getTranslations("player");
  const locale = (await getLocale()) as Locale;
  const [history, env, description] = await Promise.all([loadHistory(p.id), getEnv(), describe(p)]);
  const ld = [
    profilePageLd(env.AUTH_URL, p, description),
    breadcrumbLd(env.AUTH_URL, [
      { name: "Kokoh Masyarakat", path: "/" },
      { name: p.displayName, path: `/players/${encodeURIComponent(p.displayName)}` },
    ]),
  ];

  const seriesIds = [...new Map(history.filter((h) => h.seriesId).map((h) => [h.seriesId!, h])).values()];
  const standings = await Promise.all(
    seriesIds.map(async (h) => {
      const board = await getLeaderboard(h.seriesId!);
      const me = board.find((r) => r.userId === p.id);
      return { id: h.seriesId!, name: h.seriesName!, slug: h.seriesSlug!, status: h.seriesStatus!, size: board.length, me };
    }),
  );
  const firsts = history.filter((h) => h.place === 1).length;
  const tp = await getTranslations("placement");
  const band = (h: (typeof history)[number]) => h.placement ?? placementFromPlace(h.place);
  const best = history.length ? PLACEMENTS[Math.min(...history.map((h) => PLACEMENTS.indexOf(band(h))))]! : null;

  return (
    <PageShell title={p.displayName}>
      <JsonLd data={ld} />
      <Card className="flex flex-wrap items-center gap-4">
        <Avatar image={p.image} name={p.displayName} size={72} />
        <div className="space-y-1 text-sm">
          {p.city && <p className="inline-flex items-center gap-1.5 text-muted-foreground"><MapPin aria-hidden className="size-4" />{p.city}</p>}
          <p className="text-muted-foreground">{t("memberSince", { date: formatDate(p.createdAt, locale) })}</p>
        </div>
        <dl className="ml-auto grid grid-cols-3 gap-4 text-center">
          <div><dt className="text-xs text-muted-foreground">{t("events")}</dt><dd className="text-2xl font-bold tabular-nums">{history.length}</dd></div>
          <div><dt className="text-xs text-muted-foreground">{t("wins")}</dt><dd className="text-2xl font-bold tabular-nums">{firsts}</dd></div>
          <div><dt className="text-xs text-muted-foreground">{t("best")}</dt><dd className="text-lg font-bold leading-8">{best ? tp(best) : "–"}</dd></div>
        </dl>
      </Card>

      {standings.length > 0 && (
        <Card>
          <CardTitle className="mb-3">{t("standings")}</CardTitle>
          <ul className="divide-y divide-border">
            {standings.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 py-3 first:pt-0 last:pb-0">
                <Link href={`/series/${s.slug}#leaderboard`} className="font-semibold hover:underline">{s.name}</Link>
                {s.me && (
                  <span className="inline-flex items-center gap-3 text-sm">
                    <span className="inline-flex items-center gap-1"><Trophy aria-hidden className="size-4 text-brand" />{t("rankOf", { rank: s.me.rank, size: s.size })}</span>
                    <span className="font-bold tabular-nums">{t("points", { points: s.me.total })}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}

      <Card>
        <CardTitle className="mb-3">{t("history")}</CardTitle>
        {history.length === 0 ? (
          <EmptyState>{t("noHistory")}</EmptyState>
        ) : (
          <div className="-mx-5 overflow-x-auto sm:-mx-6">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th scope="col" className="px-5 py-2 sm:px-6">{t("tournament")}</th>
                  <th scope="col" className="px-2 py-2 text-right">{t("place")}</th>
                  <th scope="col" className="px-2 py-2 text-center">{t("wld")}</th>
                  <th scope="col" className="px-5 py-2 text-right sm:px-6">{t("pointsCol")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {history.map((h) => (
                  <tr key={h.tournamentId}>
                    <td className="px-5 py-2 sm:px-6">
                      <Link href={`/tournaments/${h.slug}`} className="font-medium hover:underline">{h.name}</Link>
                      <span className="block text-xs text-muted-foreground">{formatDate(h.startsAt, locale)}{h.seriesName ? ` · ${h.seriesName}` : ""}</span>
                    </td>
                    <td className="whitespace-nowrap px-2 py-2 text-right"><strong>{tp(band(h))}</strong><span className="text-muted-foreground"> · {t("fieldOf", { count: h.field })}</span></td>
                    <td className="px-2 py-2 text-center tabular-nums text-muted-foreground">{[h.wins, h.losses, h.noShowLosses].map((n) => n ?? "-").join(" / ")}</td>
                    <td className="px-5 py-2 text-right font-semibold tabular-nums sm:px-6">{h.pointsAwarded ?? "-"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </PageShell>
  );
}
