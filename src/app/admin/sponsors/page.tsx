import { asc, sql } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Card, EmptyState } from "@/components/ui/card";
import { SPONSOR_LEVELS, sponsors } from "@/db/schema";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminSponsorsList() {
  await requireAdmin();
  const t = await getTranslations("admin.sponsors");
  const rows = await (await getDb()).select().from(sponsors).orderBy(asc(sql`case ${sponsors.level} ${sql.raw(SPONSOR_LEVELS.map((l, i) => `when '${l}' then ${i}`).join(" "))} end`), asc(sponsors.sortOrder), asc(sponsors.name));
  return (
    <PageShell wide title={t("listTitle")} actions={<Link href="/admin/sponsors/new" className={buttonVariants({ size: "sm" })}>{t("new")}</Link>}>
      {rows.length === 0 ? (
        <EmptyState>{t("empty")}</EmptyState>
      ) : (
        <Card className="p-0 sm:p-0">
          <ul className="divide-y divide-border">
            {rows.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="flex items-center gap-3">
                  {r.logoUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={r.logoUrl} alt="" className="h-10 w-16 rounded bg-white object-contain" />
                  ) : (
                    <span className="grid h-10 w-16 place-items-center rounded bg-muted text-xs text-muted-foreground">{t("noLogo")}</span>
                  )}
                  <div>
                    <Link href={`/admin/sponsors/${r.id}`} className="font-semibold hover:underline">{r.name}</Link>
                    <p className="text-xs text-muted-foreground">{[t(`levels.${r.level}`), t(`weights.${r.weight}`), r.websiteUrl].filter(Boolean).join(" · ")}</p>
                  </div>
                </div>
                <span className="rounded-full bg-muted px-2.5 py-0.5 text-xs font-semibold">{r.active ? t("shown") : t("hidden")}</span>
              </li>
            ))}
          </ul>
        </Card>
      )}
    </PageShell>
  );
}
