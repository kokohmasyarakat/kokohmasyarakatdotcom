import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { Card, EmptyState } from "@/components/ui/card";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("me"))("tournamentsTitle"), robots: { index: false } };
}

// Phase 3 lists the player's entries here.
export default async function MyTournamentsPage() {
  await requireUser("/me/tournaments");
  const t = await getTranslations("me");
  return (
    <PageShell title={t("tournamentsTitle")}>
      <Card className="space-y-4">
        <EmptyState>{t("tournamentsEmpty")}</EmptyState>
        <Link href="/" className="text-sm font-semibold text-brand hover:underline">{t("browse")}</Link>
      </Card>
    </PageShell>
  );
}
