import { getTranslations } from "next-intl/server";
import { getEnv } from "@/lib/env";
import { formatDate, formatDateTime, formatIdr } from "@/lib/format";
import { latestResultTournaments, listPublicSeries, listPublicTournaments, podium } from "@/lib/queries";
import { SITE_NAME } from "@/lib/seo";
import { contentPath, FAQ_KEYS, localize } from "@/lib/content";
import { listPublishedContent } from "@/lib/content-queries";

// Built per request from D1, like the sitemap.
export const dynamic = "force-dynamic";

/**
 * /llms.txt (llmstxt.org): a plain Markdown summary for AI answer engines, with the current schedule,
 * series and results, so an assistant can answer "when is the next Kokoh Masyarakat tournament?"
 * from one fetch. Everything here is public on the site already.
 */
export async function GET() {
  const L = "en" as const;
  const [env, meta, tt, faq] = await Promise.all([
    getEnv(),
    getTranslations({ locale: L, namespace: "meta" }),
    getTranslations({ locale: L, namespace: "tournament" }),
    getTranslations({ locale: L, namespace: "faq" }),
  ]);
  const base = env.AUTH_URL.replace(/\/$/, "");
  const [upcoming, allSeries, latest, content] = await Promise.all([
    listPublicTournaments({ filter: "upcoming", limit: 20 }),
    listPublicSeries(),
    latestResultTournaments(5),
    listPublishedContent().catch(() => []),
  ]);
  const pages = content.filter((c) => c.indexable);
  // A published FAQ page from /admin/pages replaces the default questions.
  const faqPage = pages.find((c) => c.slug === "faq");
  const faqItems = faqPage && localize(faqPage, L).faq.length ? localize(faqPage, L).faq : FAQ_KEYS.map((k) => ({ q: faq(`items.${k}.q`), a: faq(`items.${k}.a`) }));
  const podiums = await Promise.all(latest.map((t) => podium(t.id)));

  const out: string[] = [
    `# ${SITE_NAME}`,
    "",
    `> ${meta("description")}`,
    "",
    "Situs resmi seri turnamen Kokoh Masyarakat (Indonesia). Bahasa utama: Bahasa Indonesia; tersedia juga dalam bahasa Inggris. Waktu ditulis dalam WIB (Asia/Jakarta).",
    "",
    "## Halaman utama",
    "",
    `- [Beranda](${base}/): turnamen berikutnya, pendaftaran yang dibuka, 10 besar klasemen, hasil terbaru`,
    `- [Semua turnamen](${base}/tournaments): jadwal lengkap, filter akan datang, pendaftaran dibuka, sudah lewat`,
    `- [Tentang](${base}/about)`,
    `- [Tanya jawab](${base}/faq)`,
    `- [Berita dan laporan turnamen](${base}/news)`,
    `- [Peraturan umum](${base}/rules)`,
    `- [Buat akun](${base}/register): gratis, diperlukan untuk mendaftar turnamen`,
    "",
    "## Seri",
    "",
    ...(allSeries.length ? allSeries.map((s) => `- [${s.name}](${base}/series/${s.slug}): jadwal, cara menghitung poin, klasemen`) : ["- Belum ada seri yang diumumkan."]),
    "",
    "## Turnamen akan datang",
    "",
    ...(upcoming.length
      ? upcoming.map((t) => {
          const place = t.isOnline ? tt("online") : (t.venueName ?? tt("venueTba"));
          const fee = t.entryFeeAmount ? formatIdr(t.entryFeeAmount) : tt("free");
          const spots = t.capacity == null ? `${t.confirmed} pemain terdaftar` : `${t.confirmed}/${t.capacity} tempat terisi`;
          return `- [${t.name}](${base}/tournaments/${t.slug}): ${formatDateTime(t.startsAt, L)} WIB, ${place}, ${fee}, ${tt(`status.${t.status}`)}, ${spots}${t.seriesName ? `, seri ${t.seriesName}` : ""}`;
        })
      : ["- Belum ada turnamen terjadwal."]),
    "",
    "## Hasil terbaru",
    "",
    ...(latest.length
      ? latest.map((t, i) => {
          const top = (podiums[i] ?? []).filter((p) => !p.deleted).map((p) => `${p.place}. ${p.displayName}`).join(", ");
          return `- [${t.name}](${base}/tournaments/${t.slug}) (${formatDate(t.startsAt, L)}): ${top || "hasil di halaman turnamen"}`;
        })
      : ["- Belum ada hasil yang diumumkan."]),
    "",
    ...(pages.some((c) => c.kind === "post")
      ? ["## Berita terbaru", "", ...pages.filter((c) => c.kind === "post").slice(0, 10).map((c) => `- [${localize(c, L).title}](${base}${contentPath(c)})${localize(c, L).seoDescription ? `: ${localize(c, L).seoDescription}` : ""}`), ""]
      : []),
    "## Tanya jawab",
    "",
    ...faqItems.flatMap((i) => [`### ${i.q}`, "", i.a, ""]),
  ];

  return new Response(out.join("\n"), {
    headers: { "content-type": "text/markdown; charset=utf-8", "cache-control": "public, max-age=3600" },
  });
}
