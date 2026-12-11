import { and, asc, desc, eq, lt, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/sqlite-core";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { auditLog, registrations, tournaments, users } from "@/db/schema";
import { formatDateTime, type Locale } from "@/lib/format";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };
const PAGE = 50;

/** Read-only audit log (BRIEF 5.4), newest first, filterable by tournament or user, 50 per page. */
export default async function AuditPage({ searchParams }: PageProps<"/admin/audit">) {
  await requireAdmin();
  const sp = await searchParams;
  const str = (v: unknown) => (typeof v === "string" && /^[\w-]{1,64}$/.test(v) ? v : "");
  const tournamentId = str(sp.tournament);
  const userId = str(sp.user);
  const before = typeof sp.before === "string" && /^\d+_[\w-]+$/.test(sp.before) ? sp.before.split("_") : null;
  const t = await getTranslations("admin.audit");
  const locale = (await getLocale()) as Locale;
  const db = await getDb();
  const actor = alias(users, "actor");

  const where = and(
    tournamentId
      ? or(eq(auditLog.entityId, tournamentId), sql`${auditLog.entityId} in (select id from ${registrations} where tournament_id = ${tournamentId})`)
      : undefined,
    userId
      ? or(eq(auditLog.actorUserId, userId), eq(auditLog.entityId, userId), sql`${auditLog.entityId} in (select id from ${registrations} where user_id = ${userId})`)
      : undefined,
    before
      ? or(lt(auditLog.createdAt, new Date(Number(before[0]))), and(eq(auditLog.createdAt, new Date(Number(before[0]))), lt(auditLog.id, before[1]!)))
      : undefined,
  );

  const [rows, tournamentOptions, userRow] = await Promise.all([
    db
      .select({ id: auditLog.id, action: auditLog.action, entityType: auditLog.entityType, entityId: auditLog.entityId, before: auditLog.before, after: auditLog.after, createdAt: auditLog.createdAt, actorId: actor.id, actorName: actor.displayName })
      .from(auditLog)
      .leftJoin(actor, eq(actor.id, auditLog.actorUserId))
      .where(where)
      .orderBy(desc(auditLog.createdAt), desc(auditLog.id))
      .limit(PAGE + 1),
    db.select({ id: tournaments.id, name: tournaments.name }).from(tournaments).orderBy(desc(tournaments.startsAt), asc(tournaments.name)).limit(200),
    userId ? db.select({ displayName: users.displayName }).from(users).where(eq(users.id, userId)).get() : Promise.resolve(undefined),
  ]);
  const page = rows.slice(0, PAGE);
  const last = page.at(-1);
  const params = (extra: Record<string, string>) =>
    "?" + new URLSearchParams(Object.entries({ tournament: tournamentId, user: userId, ...extra }).filter(([, v]) => v)).toString();
  const json = (v: unknown) => (v === null || v === undefined ? "" : JSON.stringify(v, null, 2));

  return (
    <PageShell wide title={t("title")}>
      <form className="flex flex-wrap items-center gap-2">
        <select name="tournament" defaultValue={tournamentId} aria-label={t("tournament")} className="h-10 max-w-xs rounded-lg border border-border bg-surface px-2 text-sm">
          <option value="">{t("allTournaments")}</option>
          {tournamentOptions.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
        </select>
        {userId && <input type="hidden" name="user" value={userId} />}
        <button className={buttonVariants({ variant: "outline", size: "sm" })}>{t("filter")}</button>
        {userId && (
          <Link href={params({ user: "" })} className="rounded-full bg-muted px-3 py-1 text-sm hover:bg-border">
            {t("userFilter", { name: userRow?.displayName ?? userId })} ×
          </Link>
        )}
      </form>
      <Card className="p-0 sm:p-0">
        {page.length === 0 ? (
          <div className="p-6"><EmptyState>{t("empty")}</EmptyState></div>
        ) : (
          <ul className="divide-y divide-border">
            {page.map((r) => (
              <li key={r.id} className="space-y-1 px-4 py-3 text-sm">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-xs text-muted-foreground tabular-nums">{formatDateTime(r.createdAt, locale)}</span>
                  <code className="rounded bg-muted px-1.5 py-0.5 text-xs">{r.action}</code>
                  <span>
                    {r.actorId ? <Link href={`/admin/users/${r.actorId}`} className="font-medium hover:underline">{r.actorName}</Link> : <span className="text-muted-foreground">{t("system")}</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">
                    {r.entityType === "tournament" ? <Link href={`/admin/tournaments/${r.entityId}`} className="hover:underline">{t("entity.tournament")}</Link>
                      : r.entityType === "user" ? <Link href={`/admin/users/${r.entityId}`} className="hover:underline">{t("entity.user")}</Link>
                      : r.entityType === "series" ? <Link href={`/admin/series/${r.entityId}`} className="hover:underline">{t("entity.series")}</Link>
                      : t(`entity.${r.entityType === "registration" ? "registration" : "other"}`)}
                  </span>
                </div>
                {(r.before !== null || r.after !== null) && (
                  <details>
                    <summary className="cursor-pointer text-xs text-muted-foreground">{t("details")}</summary>
                    <div className="mt-2 grid gap-2 md:grid-cols-2">
                      {r.before !== null && <pre className="max-h-64 overflow-auto rounded bg-muted p-2 text-xs"><strong>{t("before")}</strong>{"\n"}{json(r.before)}</pre>}
                      {r.after !== null && <pre className="max-h-64 overflow-auto rounded bg-muted p-2 text-xs"><strong>{t("after")}</strong>{"\n"}{json(r.after)}</pre>}
                    </div>
                  </details>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
      <div className="flex gap-2">
        {before && <Link href={params({})} className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("newest")}</Link>}
        {rows.length > PAGE && last && <Link href={params({ before: `${last.createdAt.getTime()}_${last.id}` })} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("older")}</Link>}
      </div>
    </PageShell>
  );
}
