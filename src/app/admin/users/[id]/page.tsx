import { desc, eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { adminUpdateProfile } from "@/app/admin/users/actions";
import { InviteForm, UserControls } from "@/components/admin/user-controls";
import { canInvite } from "@/lib/invite";
import { ProfileForm } from "@/components/me/profile-form";
import { PageShell } from "@/components/page";
import { EntryStatusBadge, PaymentBadge } from "@/components/tournaments/entry-badges";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { registrations, tournaments, users } from "@/db/schema";
import { formatDate, formatDateTime, type Locale } from "@/lib/format";
import { userActivity } from "@/lib/analytics/reports";
import { latestConsent } from "@/lib/analytics/store";
import { getEnv } from "@/lib/env";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";
import { isMasterEmail } from "@/lib/master-admin";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function UserPage({ params }: PageProps<"/admin/users/[id]">) {
  const { user: me } = await requireAdmin();
  const { id } = await params;
  const db = await getDb();
  const u = await db.select().from(users).where(eq(users.id, id)).get();
  if (!u) notFound();
  const t = await getTranslations("admin.users");
  const locale = (await getLocale()) as Locale;
  const entries = await db
    .select({ id: registrations.id, status: registrations.status, paymentStatus: registrations.paymentStatus, tournamentId: tournaments.id, name: tournaments.name, startsAt: tournaments.startsAt })
    .from(registrations)
    .innerJoin(tournaments, eq(tournaments.id, registrations.tournamentId))
    .where(eq(registrations.userId, id))
    .orderBy(desc(tournaments.startsAt));
  const hidden = u.email.endsWith(".invalid");
  const env = await getEnv();
  const [activity, consent] = await Promise.all([userActivity(env.DB, u.id), latestConsent(env.DB, u.id)]);
  const ta = await getTranslations("admin.activity");
  const invitable = !u.deletedAt && (await canInvite(db, u.id));

  return (
    <PageShell
      wide
      title={u.displayName}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href="/admin/users" className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("back")}</Link>
          <Link href={`/admin/audit?user=${u.id}`} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("audit")}</Link>
          <a href={`/api/admin/users/${u.id}/export`} download className={buttonVariants({ variant: "outline", size: "sm" })}>{ta("export")}</a>
          {!u.deletedAt && <Link href={`/players/${encodeURIComponent(u.displayName)}`} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("publicPage")}</Link>}
        </div>
      }
    >
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <Card>
          <dl className="grid gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
            <div><dt className="text-xs text-muted-foreground">{t("fullName")}</dt><dd>{u.name}</dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("email")}</dt><dd>{hidden ? (u.email.startsWith("walkin+") ? t("walkin") : "–") : u.email}{!hidden && !u.emailVerified && <span className="ml-2 text-xs text-muted-foreground">{t("unverified")}</span>}</dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("phone")}</dt><dd>{u.phone ?? "–"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("city")}</dt><dd>{u.city ?? "–"}</dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("role")}</dt><dd>{t(`roles.${u.role}`)}</dd></div>
            <div><dt className="text-xs text-muted-foreground">{t("joined")}</dt><dd>{formatDateTime(u.createdAt, locale)}</dd></div>
            {u.banned && !u.deletedAt && <div className="sm:col-span-2"><dt className="text-xs text-danger">{t("banned")}</dt><dd>{u.banReason ?? "–"}</dd></div>}
            {u.deletedAt && <div className="sm:col-span-2"><dt className="text-xs text-muted-foreground">{t("deleted")}</dt><dd>{formatDate(u.deletedAt, locale)}</dd></div>}
          </dl>
        </Card>
        <Card className="space-y-3">
          <CardTitle>{t("actions")}</CardTitle>
          {u.deletedAt ? <p className="text-sm text-muted-foreground">{t("deletedNoActions")}</p> : <UserControls userId={u.id} role={u.role} banned={u.banned} self={u.id === me.id} canBeAdmin={isMasterEmail(u.email)} />}
        </Card>
      </div>
      {invitable && (
        <Card>
          <CardTitle className="mb-3">{t("invite.title")}</CardTitle>
          <InviteForm userId={u.id} email={hidden ? null : u.email} />
        </Card>
      )}
      {!u.deletedAt && (
        <Card>
          <CardTitle className="mb-3">{t("editProfile")}</CardTitle>
          <ProfileForm save={adminUpdateProfile.bind(null, u.id)} defaults={{ name: u.name, displayName: u.displayName, phone: u.phone ?? "", city: u.city ?? "" }} />
        </Card>
      )}
      <Card>
        <CardTitle className="mb-3">{ta("title")}</CardTitle>
        <dl className="mb-4 grid gap-x-6 gap-y-3 text-sm sm:grid-cols-4">
          <div><dt className="text-xs text-muted-foreground">{ta("consent")}</dt><dd>{consent ? `${consent.analytics ? ta("analyticsOn") : ta("analyticsOff")} · ${consent.marketing ? ta("marketingOn") : ta("marketingOff")}` : ta("noConsent")}</dd>{consent && <dd className="text-xs text-muted-foreground">{formatDateTime(new Date(consent.at), locale)} · v{consent.version}</dd>}</div>
          <div><dt className="text-xs text-muted-foreground">{ta("firstTouch")}</dt><dd>{activity.firstTouch ? `${activity.firstTouch.utm_source ?? activity.firstTouch.referrer_host ?? ta("direct")}${activity.firstTouch.utm_campaign ? ` · ${activity.firstTouch.utm_campaign}` : ""}` : "–"}</dd>{activity.firstTouch && <dd className="text-xs text-muted-foreground">{activity.firstTouch.path} · {formatDate(new Date(activity.firstTouch.ts), locale)}</dd>}</div>
          <div><dt className="text-xs text-muted-foreground">{ta("pageviews")}</dt><dd className="tabular-nums">{activity.totals.pageviews} · {ta("sessions", { n: activity.totals.sessions })}</dd></div>
          <div><dt className="text-xs text-muted-foreground">{ta("browsers")}</dt><dd className="tabular-nums">{activity.totals.browsers}</dd></div>
        </dl>
        {activity.events.length === 0 ? (
          <EmptyState>{ta("empty")}</EmptyState>
        ) : (
          <ol className="max-h-80 divide-y divide-border overflow-y-auto text-sm">
            {activity.events.map((e, i) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-1.5">
                <span className="font-mono text-xs">{e.path}</span>
                <span className="text-xs text-muted-foreground">
                  {[e.utm_source ?? e.referrer_host, e.utm_campaign, e.device, e.browser, [e.city, e.country].filter(Boolean).join(", ")].filter(Boolean).join(" · ")} · {formatDateTime(new Date(e.ts), locale)}
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="mt-2 text-xs text-muted-foreground">{ta("hint")}</p>
      </Card>
      <Card>
        <CardTitle className="mb-3">{t("entriesTitle")}</CardTitle>
        {entries.length === 0 ? (
          <EmptyState>{t("noEntries")}</EmptyState>
        ) : (
          <ul className="divide-y divide-border">
            {entries.map((e) => (
              <li key={e.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
                <span>
                  <Link href={`/admin/tournaments/${e.tournamentId}/entries`} className="font-medium hover:underline">{e.name}</Link>
                  <span className="ml-2 text-muted-foreground">{formatDate(e.startsAt, locale)}</span>
                </span>
                <span className="flex gap-1.5"><EntryStatusBadge status={e.status} />{e.paymentStatus !== "not_required" && <PaymentBadge status={e.paymentStatus} />}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </PageShell>
  );
}
