import { desc } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { contentPages } from "@/db/schema";
import { BUILTIN_PAGES, contentPath } from "@/lib/content";
import { formatDate, type Locale } from "@/lib/format";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminPagesList() {
  await requireAdmin();
  const t = await getTranslations("admin.pages");
  const locale = (await getLocale()) as Locale;
  const rows = await (await getDb()).select().from(contentPages).orderBy(desc(contentPages.updatedAt));
  const missing = (Object.keys(BUILTIN_PAGES) as (keyof typeof BUILTIN_PAGES)[]).filter((s) => !rows.some((r) => r.slug === s && r.status === "published"));
  return (
    <PageShell wide title={t("listTitle")} actions={<Link href="/admin/pages/new" className={buttonVariants({ size: "sm" })}>{t("new")}</Link>}>
      {missing.length > 0 && (
        <Card>
          <CardTitle className="mb-2">{t("builtinTitle")}</CardTitle>
          <p className="mb-3 text-sm text-muted-foreground">{t("builtinHint")}</p>
          <div className="flex flex-wrap gap-2">
            {missing.map((s) => {
              const existing = rows.find((r) => r.slug === s);
              return (
                <Link key={s} href={existing ? `/admin/pages/${existing.id}` : `/admin/pages/new?slug=${s}`} className={buttonVariants({ variant: "outline", size: "sm" })}>
                  {BUILTIN_PAGES[s]} {existing ? `(${t("statuses.draft")})` : ""}
                </Link>
              );
            })}
          </div>
        </Card>
      )}
      <Card className="p-0 sm:p-0">
        {rows.length === 0 ? (
          <p className="p-6 text-center text-sm text-muted-foreground">{t("empty")}</p>
        ) : (
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <Link href={`/admin/pages/${r.id}`} className="font-semibold hover:underline">{locale === "id" && r.titleId ? r.titleId : r.titleEn}</Link>
                  <p className="text-xs text-muted-foreground">
                    {contentPath(r)} · {t(`kinds.${r.kind}`)} · {formatDate(r.updatedAt, locale)}
                    {!r.indexable && ` · ${t("noindex")}`}
                    {!r.titleId || !r.bodyId ? ` · ${t("missingId")}` : ""}
                  </p>
                </div>
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${r.status === "published" ? "bg-success/15 text-success" : "bg-muted"}`}>{t(`statuses.${r.status}`)}</span>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </PageShell>
  );
}
