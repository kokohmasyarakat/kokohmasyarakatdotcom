import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { Card } from "@/components/ui/card";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function AdminPage() {
  const { user } = await requireAdmin();
  const t = await getTranslations("admin");
  return (
    <PageShell title={t("title")}>
      <Card className="space-y-2">
        <p className="font-medium">{user.displayName}</p>
        <p className="text-sm text-muted-foreground">{t("phase1")}</p>
      </Card>
    </PageShell>
  );
}
