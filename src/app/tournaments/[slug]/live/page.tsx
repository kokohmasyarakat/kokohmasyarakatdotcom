import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { NextIntlClientProvider } from "next-intl";
import { getMessages, getTranslations } from "next-intl/server";
import { cache, ViewTransition } from "react";
import { LiveBoard } from "@/components/live/live-board";
import { StatusBadge } from "@/components/tournaments/status-badge";
import { isPublicStatus } from "@/lib/domain/tournament-status";
import { loadLiveView } from "@/lib/live-view";
import { getDb, getTournamentBySlug } from "@/lib/queries";
import { pageMetadata } from "@/lib/seo";

const load = cache(async (slug: string) => {
  const row = await getTournamentBySlug(slug);
  return row && isPublicStatus(row.t.status) ? row.t : null;
});

export async function generateMetadata({ params }: PageProps<"/tournaments/[slug]/live">): Promise<Metadata> {
  const t = await load((await params).slug);
  if (!t) return {};
  const title = (await getTranslations("live"))("title", { name: t.name });
  // Only of use during the event; search engines keep the tournament page.
  return pageMetadata({ title, description: title, path: `/tournaments/${t.slug}/live`, noindex: true });
}

export default async function LivePage({ params }: PageProps<"/tournaments/[slug]/live">) {
  const t = await load((await params).slug);
  const view = t && (await loadLiveView(await getDb(), t.id));
  if (!view) notFound();
  const tr = await getTranslations("live");
  // The same round names as on the TO page.
  const to = await getTranslations("organizer.round");
  const { live } = await getMessages();
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <Link href={`/tournaments/${t.slug}`} className="text-sm text-muted-foreground hover:underline">← {tr("back")}</Link>
      <div className="space-y-2">
        <StatusBadge status={t.status} />
        <h1 className="break-words font-display text-3xl leading-none sm:text-5xl">{t.name}</h1>
      </div>
      {/* No page fade each time a result comes in. */}
      <ViewTransition update="none">
        <div>
          <NextIntlClientProvider messages={{ live }}>
            <LiveBoard slug={t.slug} view={view} running={t.status === "in_progress"} roundNames={view.rounds.map((r) => (r.left === null ? to("swiss", { round: r.round }) : to(`cut${r.left as 2 | 4 | 8}`)))} />
          </NextIntlClientProvider>
        </div>
      </ViewTransition>
    </div>
  );
}
