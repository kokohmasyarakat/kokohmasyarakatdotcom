import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { num } from "@/components/admin/analytics-bits";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { AUDIENCE_KEYS, audienceMembers, exportable } from "@/lib/analytics/audiences";
import { getEnv } from "@/lib/env";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AudiencesPage() {
  await requireAdmin();
  const t = await getTranslations("admin.audiences");
  const { DB } = await getEnv();
  const all = await Promise.all(AUDIENCE_KEYS.map((k) => audienceMembers(DB, k)));
  return (
    <PageShell wide title={t("title")}>
      <p className="text-sm text-muted-foreground">{t("intro")}</p>
      <div className="grid gap-4 md:grid-cols-2">
        {AUDIENCE_KEYS.map((key, i) => {
          const members = all[i]!;
          const ok = exportable(members);
          return (
            <Card key={key} className="flex flex-col gap-3">
              <CardTitle className="text-base">{t(`items.${key}.name`)}</CardTitle>
              <p className="text-sm text-muted-foreground">{t(`items.${key}.description`)}</p>
              <p className="text-sm">
                <span className="text-2xl font-bold tabular-nums">{num(members.length)}</span> {t("players")} · <span className="font-semibold tabular-nums">{num(ok.length)}</span> {t("exportable")}
              </p>
              {members.length > 0 && (
                <ul className="flex flex-wrap gap-1.5 text-xs">
                  {members.slice(0, 12).map((m) => (
                    <li key={m.id}><Link href={`/admin/users/${m.id}`} className="rounded-full bg-muted px-2 py-0.5 hover:underline">{m.displayName}</Link></li>
                  ))}
                  {members.length > 12 && <li className="px-2 py-0.5 text-muted-foreground">+{members.length - 12}</li>}
                </ul>
              )}
              {/* Pinned to the bottom so the actions line up across cards of different heights. */}
              <div className="mt-auto pt-1">
                {ok.length > 0 ? (
                  <a href={`/api/admin/audiences/${key}`} className={buttonVariants({ variant: "outline", size: "sm" })} download>{t("export")}</a>
                ) : (
                  <p className="text-xs text-muted-foreground">{t("nothingToExport")}</p>
                )}
              </div>
            </Card>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">{t("footnote")}</p>
    </PageShell>
  );
}
