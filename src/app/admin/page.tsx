import { and, asc, desc, eq, gte, inArray, notInArray, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { StatusBadge } from "@/components/tournaments/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { registrations, tournaments, users } from "@/db/schema";
import { formatDate, formatDateTime, type Locale } from "@/lib/format";
import { confirmedCountSql, getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminDashboard() {
  await requireAdmin();
  const t = await getTranslations("admin.dashboard");
  const tt = await getTranslations("tournament");
  const locale = (await getLocale()) as Locale;
  const db = await getDb();

  const [upcoming, pending, unpaid, signups] = await Promise.all([
    db
      .select({ id: tournaments.id, name: tournaments.name, startsAt: tournaments.startsAt, status: tournaments.status, capacity: tournaments.capacity, confirmed: confirmedCountSql })
      .from(tournaments)
      .where(and(gte(tournaments.startsAt, new Date()), notInArray(tournaments.status, ["completed", "cancelled"])))
      .orderBy(asc(tournaments.startsAt))
      .limit(5),
    db.select({ n: sql<number>`count(*)` }).from(registrations).where(eq(registrations.status, "pending")).get(),
    db
      .select({ n: sql<number>`count(*)` })
      .from(registrations)
      .where(and(eq(registrations.paymentStatus, "unpaid"), inArray(registrations.status, ["pending", "confirmed", "waitlisted"])))
      .get(),
    db
      .select({ id: users.id, displayName: users.displayName, city: users.city, createdAt: users.createdAt })
      .from(users)
      .where(sql`${users.deletedAt} is null`)
      .orderBy(desc(users.createdAt))
      .limit(5),
  ]);

  return (
    <PageShell
      wide
      title={(await getTranslations("admin"))("title")}
      actions={<Link href="/admin/tournaments/new" className={buttonVariants({ size: "sm" })}>{t("newTournament")}</Link>}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <p className="text-sm text-muted-foreground">{t("pending")}</p>
          <p className="mt-1 text-3xl font-bold">{pending?.n ?? 0}</p>
        </Card>
        <Card>
          <p className="text-sm text-muted-foreground">{t("unpaid")}</p>
          <p className="mt-1 text-3xl font-bold">{unpaid?.n ?? 0}</p>
        </Card>
      </div>
      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardTitle className="mb-4">{t("upcoming")}</CardTitle>
          {upcoming.length === 0 ? (
            <EmptyState>{t("upcomingEmpty")}</EmptyState>
          ) : (
            <ul className="divide-y divide-border">
              {upcoming.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <div>
                    <Link href={`/admin/tournaments/${u.id}`} className="font-medium hover:underline">{u.name}</Link>
                    <p className="text-xs text-muted-foreground">
                      {formatDateTime(u.startsAt, locale)} · {u.capacity ? tt("spots", { taken: u.confirmed, capacity: u.capacity }) : tt("spotsUnlimited", { taken: u.confirmed })}
                    </p>
                  </div>
                  <StatusBadge status={u.status} />
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card>
          <CardTitle className="mb-4">{t("signups")}</CardTitle>
          {signups.length === 0 ? (
            <EmptyState>{t("signupsEmpty")}</EmptyState>
          ) : (
            <ul className="divide-y divide-border">
              {signups.map((u) => (
                <li key={u.id} className="flex justify-between gap-2 py-3 text-sm">
                  <span className="font-medium"><Link href={`/admin/users/${u.id}`} className="hover:underline">{u.displayName}</Link>{u.city && <span className="font-normal text-muted-foreground"> · {u.city}</span>}</span>
                  <span className="text-muted-foreground">{formatDate(u.createdAt, locale)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </PageShell>
  );
}
