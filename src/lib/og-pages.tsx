import { getTranslations } from "next-intl/server";
import { isPublicStatus } from "@/lib/domain/tournament-status";
import { formatDate, formatDateTime, formatIdr } from "@/lib/format";
import { ogImage, type OgCardProps } from "@/lib/og";
import { getPlayer, getSeriesBySlug, getTournamentBySlug, listPublicTournaments, playerHistory, seriesTournaments } from "@/lib/queries";
import { plainText } from "@/lib/seo";
import { currentSeries, getLeaderboard } from "@/lib/standings";

/**
 * What each page's link preview shows. Crawlers send no locale cookie, so previews are always in
 * Bahasa Indonesia, the site's default language. Drafts and unknown pages get the site card, so a
 * preview never reveals an unpublished tournament.
 */
const L = "en" as const;

export async function siteOg(): Promise<Response> {
  const [t, home] = await Promise.all([getTranslations({ locale: L, namespace: "og" }), getTranslations({ locale: L, namespace: "home" })]);
  const [next, current] = await Promise.all([listPublicTournaments({ filter: "upcoming", limit: 1 }), currentSeries()]);
  const lines = [home.raw("heroBody") as string];
  if (next[0]) lines.push(t("nextUp", { name: next[0].name, date: formatDate(next[0].startsAt, L) }));
  if (current) lines.push(t("currentSeries", { name: current.name }));
  return ogImage({ kicker: t("homeKicker"), title: home.raw("heroTitle") as string, lines });
}

const STATIC_PAGES = {
  about: { ns: "pages", title: "aboutTitle", body: "aboutBody" },
  rules: { ns: "pages", title: "rulesTitle", body: "rulesBody" },
  privacy: { ns: "pages", title: "privacyTitle", body: null },
  terms: { ns: "pages", title: "termsTitle", body: null },
  register: { ns: "og", title: "registerTitle", body: "registerBody" },
  login: { ns: "og", title: "loginTitle", body: "loginBody" },
} as const;

export async function staticPageOg(page: keyof typeof STATIC_PAGES): Promise<Response> {
  const def = STATIC_PAGES[page];
  const [t, ns] = await Promise.all([getTranslations({ locale: L, namespace: "og" }), getTranslations({ locale: L, namespace: def.ns })]);
  return ogImage({ kicker: t("siteKicker"), title: ns(def.title), lines: def.body ? [plainText(ns.raw(def.body) as string, 90)] : [] });
}

export async function tournamentsOg(): Promise<Response> {
  const [t, tt] = await Promise.all([getTranslations({ locale: L, namespace: "og" }), getTranslations({ locale: L, namespace: "tournament" })]);
  const [upcoming, open] = await Promise.all([listPublicTournaments({ filter: "upcoming" }), listPublicTournaments({ filter: "open" })]);
  return ogImage({
    kicker: t("siteKicker"),
    title: tt("listTitle"),
    lines: [tt("listIntro")],
    stats: [
      { label: tt("filters.upcoming"), value: String(upcoming.length) },
      { label: tt("filters.open"), value: String(open.length) },
    ],
  });
}

const TONE: Record<string, NonNullable<OgCardProps["badge"]>["tone"]> = {
  registration_open: "success",
  registration_closed: "muted",
  in_progress: "brand",
  completed: "muted",
  cancelled: "muted",
  published: "brand",
};

export async function tournamentOg(slug: string): Promise<Response> {
  const row = await getTournamentBySlug(slug);
  if (!row || !isPublicStatus(row.t.status)) return siteOg();
  const { t: e, seriesName, confirmed } = row;
  const [t, tt] = await Promise.all([getTranslations({ locale: L, namespace: "og" }), getTranslations({ locale: L, namespace: "tournament" })]);
  const place = e.isOnline ? tt("online") : (e.venueName ?? tt("venueTba"));
  const fee = e.entryFeeAmount ? formatIdr(e.entryFeeAmount) : tt("free");
  const spots = e.capacity == null ? tt("spotsUnlimited", { taken: confirmed }) : confirmed >= e.capacity ? t("full") : t("spotsLeft", { count: e.capacity - confirmed });
  return ogImage({
    kicker: seriesName ? `${t("tournamentKicker")} · ${seriesName}` : t("tournamentKicker"),
    title: e.name,
    lines: [formatDateTime(e.startsAt, L), place, `${fee} · ${spots}`],
    badge: { text: tt(`status.${e.status}`), tone: TONE[e.status] },
  });
}

export async function seriesOg(slug: string): Promise<Response> {
  const s = await getSeriesBySlug(slug);
  if (!s || s.status === "draft") return siteOg();
  const [t, st] = await Promise.all([getTranslations({ locale: L, namespace: "og" }), getTranslations({ locale: L, namespace: "series" })]);
  const [events, board] = await Promise.all([seriesTournaments(s.id), getLeaderboard(s.id)]);
  const leader = board.find((r) => r.rank === 1 && !r.deleted);
  const stats = [
    { label: t("tournaments"), value: String(events.length) },
    { label: t("players"), value: String(board.length) },
  ];
  if (leader) stats.push({ label: t("leader"), value: leader.displayName });
  const description = plainText(s.description, 90);
  return ogImage({
    kicker: (s.season ?? s.seasonYear) ? `${t("seriesKicker")} · ${st("season", { year: String(s.season ?? s.seasonYear) })}` : t("seriesKicker"),
    title: s.name,
    lines: description ? [description] : [],
    stats,
    badge: { text: st(`status.${s.status}`), tone: s.status === "active" ? "success" : "muted" },
  });
}

export async function playerOg(displayName: string): Promise<Response> {
  const p = await getPlayer(displayName);
  if (!p) return siteOg();
  const [t, pt] = await Promise.all([getTranslations({ locale: L, namespace: "og" }), getTranslations({ locale: L, namespace: "player" })]);
  const [history, current] = await Promise.all([playerHistory(p.id), currentSeries()]);
  const me = current ? (await getLeaderboard(current.id)).find((r) => r.userId === p.id) : undefined;
  const wins = history.filter((h) => h.place === 1).length;
  const best = history.length ? Math.min(...history.map((h) => h.place)) : null;
  const stats = [
    { label: pt("events"), value: String(history.length) },
    { label: pt("wins"), value: String(wins) },
    { label: pt("best"), value: best ? `#${best}` : "–" },
  ];
  if (me) stats.push({ label: t("points"), value: String(me.total) });
  const lines = [pt("memberSince", { date: formatDate(p.createdAt, L) })];
  if (me && current) lines.unshift(t("rankIn", { rank: me.rank, series: current.name }));
  return ogImage({ kicker: p.city ? `${t("playerKicker")} · ${p.city}` : t("playerKicker"), title: p.displayName, lines, stats });
}
