import { and, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ResultsGrid } from "@/components/admin/results-grid";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { liveEvents, registrations, results, tournaments, users } from "@/db/schema";
import { formatDateTime, type Locale } from "@/lib/format";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";
import { placementFromPlace } from "@/lib/leaderboard";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function ResultsPage({ params }: PageProps<"/admin/tournaments/[id]/results">) {
  await requireAdmin();
  const { id } = await params;
  const db = await getDb();
  const t = await db.select().from(tournaments).where(eq(tournaments.id, id)).get();
  if (!t) notFound();
  const tr = await getTranslations("admin.results");
  const locale = (await getLocale()) as Locale;

  const [live, entrants, existing] = await Promise.all([
    db.select({ stage: liveEvents.stage }).from(liveEvents).where(eq(liveEvents.tournamentId, id)).get(),
    db
      .select({ userId: users.id, displayName: users.displayName, name: users.name, checkedInAt: registrations.checkedInAt })
      .from(registrations)
      .innerJoin(users, eq(users.id, registrations.userId))
      .where(and(eq(registrations.tournamentId, id), eq(registrations.status, "confirmed"))),
    db
      .select({ userId: results.userId, displayName: users.displayName, name: users.name, place: results.place, placement: results.placement, wins: results.wins, losses: results.losses, noShowLosses: results.noShowLosses, pointsAwarded: results.pointsAwarded })
      .from(results)
      .innerJoin(users, eq(users.id, results.userId))
      .where(eq(results.tournamentId, id)),
  ]);
  const players = [
    ...entrants.map((e) => ({ userId: e.userId, displayName: e.displayName, name: e.name, checkedIn: Boolean(e.checkedInAt) })),
    ...existing.filter((r) => !entrants.some((e) => e.userId === r.userId)).map((r) => ({ userId: r.userId, displayName: r.displayName, name: r.name, checkedIn: true })),
  ].sort((a, b) => {
    const pa = existing.find((r) => r.userId === a.userId)?.place ?? 1e9;
    const pb = existing.find((r) => r.userId === b.userId)?.place ?? 1e9;
    return pa - pb || Number(b.checkedIn) - Number(a.checkedIn) || a.displayName.localeCompare(b.displayName);
  });
  const canEdit = ["registration_closed", "in_progress", "completed"].includes(t.status);

  return (
    <PageShell
      wide
      title={tr("title", { name: t.name })}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/tournaments/${id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>{tr("back")}</Link>
          <Link href={`/admin/tournaments/${id}/entries`} className={buttonVariants({ variant: "outline", size: "sm" })}>{tr("entries")}</Link>
        </div>
      }
    >
      <Card className="space-y-2 text-sm">
        <p>
          {t.resultsPublishedAt ? tr("statusPublished", { date: formatDateTime(t.resultsPublishedAt, locale) }) : existing.length ? tr("statusDraft") : tr("statusNone")}
        </p>
        {live && !t.resultsPublishedAt && (
          <p className="font-semibold">
            {tr(live.stage === "locked" ? "liveLocked" : "liveRunning")} <Link href={`/organizer/${id}`} className="text-brand hover:underline">{tr("liveLink")}</Link>
          </p>
        )}
        {!canEdit && <p className="text-muted-foreground">{tr("notYet")}</p>}
      </Card>
      <Card>
        {players.length === 0 ? (
          <EmptyState>{tr("noPlayers")}</EmptyState>
        ) : (
          <ResultsGrid tournamentId={id} players={players} initial={existing.map((r) => ({ ...r, placement: r.placement ?? placementFromPlace(r.place) }))} bonusPoints={t.bonusPoints} published={Boolean(t.resultsPublishedAt)} canEdit={canEdit} />
        )}
      </Card>
    </PageShell>
  );
}
