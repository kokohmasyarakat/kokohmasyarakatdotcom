import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SponsorForm } from "@/components/admin/sponsor-form";
import { PageShell } from "@/components/page";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function NewSponsorPage() {
  await requireAdmin();
  const t = await getTranslations("admin.sponsors");
  return (
    <PageShell title={t("newTitle")}>
      <SponsorForm id={null} defaults={{ name: "", websiteUrl: "", level: "sponsor", weight: "2", sortOrder: "0", active: true }} />
    </PageShell>
  );
}
