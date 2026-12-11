import { desc, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { registrations, users } from "@/db/schema";
import { formatDate, type Locale } from "@/lib/format";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function UsersPage({ searchParams }: PageProps<"/admin/users">) {
  await requireAdmin();
  const sp = await searchParams;
  const q = typeof sp.q === "string" ? sp.q.trim().slice(0, 80) : "";
  const t = await getTranslations("admin.users");
  const locale = (await getLocale()) as Locale;
  const db = await getDb();
  const like = `%${q.toLowerCase().replace(/[%_\\]/g, (c) => `\\${c}`)}%`;
  const rows = await db
    .select({
      id: users.id, displayName: users.displayName, name: users.name, email: users.email, role: users.role, banned: users.banned, deletedAt: users.deletedAt, createdAt: users.createdAt,
      entries: sql<number>`(select count(*) from ${registrations} r where r.user_id = ${users.id})`,
    })
    .from(users)
    .where(q ? sql`(lower(${users.displayName}) like ${like} escape '\\' or lower(${users.name}) like ${like} escape '\\' or lower(${users.email}) like ${like} escape '\\')` : undefined)
    .orderBy(desc(users.createdAt))
    .limit(100);

  return (
    <PageShell wide title={t("title")}>
      <form className="flex gap-2">
        <input name="q" defaultValue={q} placeholder={t("search")} aria-label={t("search")} className="h-10 w-full max-w-sm rounded-lg border border-border bg-surface px-3 text-sm" />
        <button className={buttonVariants({ variant: "outline", size: "sm" })}>{t("searchButton")}</button>
      </form>
      <Card className="p-0 sm:p-0">
        {rows.length === 0 ? (
          <div className="p-6"><EmptyState>{t("empty")}</EmptyState></div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-left text-sm">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-2">{t("user")}</th>
                  <th className="px-2 py-2">{t("email")}</th>
                  <th className="px-2 py-2">{t("role")}</th>
                  <th className="px-2 py-2 text-right">{t("entries")}</th>
                  <th className="px-4 py-2 text-right">{t("joined")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((u) => (
                  <tr key={u.id}>
                    <td className="px-4 py-2">
                      <Link href={`/admin/users/${u.id}`} className="font-semibold hover:underline">{u.displayName}</Link>
                      <span className="block text-xs text-muted-foreground">{u.name}</span>
                    </td>
                    <td className="px-2 py-2 text-muted-foreground">{u.email.endsWith(".invalid") ? "–" : u.email}</td>
                    <td className="px-2 py-2">
                      {t(`roles.${u.role}`)}
                      {u.deletedAt ? <span className="ml-2 text-xs text-muted-foreground">{t("deleted")}</span> : u.banned ? <span className="ml-2 text-xs font-semibold text-danger">{t("banned")}</span> : null}
                    </td>
                    <td className="px-2 py-2 text-right tabular-nums">{u.entries}</td>
                    <td className="px-4 py-2 text-right text-muted-foreground">{formatDate(u.createdAt, locale)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
      {rows.length === 100 && <p className="text-sm text-muted-foreground">{t("limit")}</p>}
    </PageShell>
  );
}
