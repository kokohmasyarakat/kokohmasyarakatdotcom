import { CalendarDays, MapPin } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { EntryStatusBadge, PaymentBadge } from "@/components/tournaments/entry-badges";
import { StatusBadge } from "@/components/tournaments/status-badge";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { formatDateTime, type Locale } from "@/lib/format";
import { tournamentsToRun } from "@/lib/organizer";
import { getDb, myEntries } from "@/lib/queries";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("me"))("tournamentsTitle"), robots: { index: false } };
}

type Entry = Awaited<ReturnType<typeof myEntries>>[number];

export default async function MyTournamentsPage() {
  const { user } = await requireUser("/me/tournaments");
  const t = await getTranslations("me");
  const tj = await getTranslations("join");
  const tt = await getTranslations("tournament");
  const locale = (await getLocale()) as Locale;
  const [entries, running] = await Promise.all([myEntries(user.id), tournamentsToRun(await getDb(), user.id)]);
  const now = new Date();
  const isUpcoming = (e: Entry) => e.startsAt >= now && e.status !== "completed" && e.status !== "cancelled";
  const upcoming = entries.filter(isUpcoming).reverse();
  const past = entries.filter((e) => !isUpcoming(e));

  const list = (items: Entry[]) => (
    <ul className="divide-y divide-border">
      {items.map((e) => (
        <li key={e.id} className="space-y-2 py-4 first:pt-0 last:pb-0">
          <div className="flex flex-wrap items-start justify-between gap-2">
            <Link href={`/tournaments/${e.slug}`} className="font-semibold hover:underline">{e.name}</Link>
            <div className="flex flex-wrap gap-1.5">
              <EntryStatusBadge status={e.entryStatus} />
              {e.paymentStatus !== "not_required" && <PaymentBadge status={e.paymentStatus} />}
            </div>
          </div>
          <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-muted-foreground">
            <span className="inline-flex items-center gap-1.5"><CalendarDays aria-hidden className="size-4" />{formatDateTime(e.startsAt, locale)}</span>
            <span className="inline-flex items-center gap-1.5"><MapPin aria-hidden className="size-4" />{e.isOnline ? tt("online") : (e.venueName ?? tt("venueTba"))}</span>
            {(e.status === "cancelled" || e.status === "completed") && <StatusBadge status={e.status} />}
          </p>
          {e.entryStatus === "waitlisted" && e.waitlistRank && <p className="text-sm">{tj("explain.waitlisted", { position: e.waitlistRank })}</p>}
        </li>
      ))}
    </ul>
  );

  return (
    <PageShell title={t("tournamentsTitle")}>
      {running.length > 0 && (
        <Card>
          <CardTitle className="mb-4">{t("running")}</CardTitle>
          <ul className="divide-y divide-border">
            {running.map((r) => (
              <li key={r.id} className="py-3 first:pt-0 last:pb-0">
                <Link href={`/organizer/${r.id}`} className="font-semibold hover:underline">{r.name}</Link>
                <p className="text-sm text-muted-foreground">{formatDateTime(r.startsAt, locale)}</p>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <Card>
        <CardTitle className="mb-4">{t("upcoming")}</CardTitle>
        {upcoming.length === 0 ? (
          <div className="space-y-3">
            <EmptyState>{t("tournamentsEmpty")}</EmptyState>
            <Link href="/tournaments?filter=open" className="text-sm font-semibold text-brand hover:underline">{t("browse")}</Link>
          </div>
        ) : (
          list(upcoming)
        )}
      </Card>
      {past.length > 0 && (
        <Card>
          <CardTitle className="mb-4">{t("past")}</CardTitle>
          {list(past)}
        </Card>
      )}
    </PageShell>
  );
}
