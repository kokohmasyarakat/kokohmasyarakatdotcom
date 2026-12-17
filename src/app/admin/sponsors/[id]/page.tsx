import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { CoverUpload } from "@/components/admin/cover-upload";
import { SponsorForm } from "@/components/admin/sponsor-form";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { sponsors } from "@/db/schema";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function EditSponsorPage({ params, searchParams }: PageProps<"/admin/sponsors/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const created = (await searchParams).created === "1";
  const row = await (await getDb()).select().from(sponsors).where(eq(sponsors.id, id)).get();
  if (!row) notFound();
  const t = await getTranslations("admin.sponsors");
  return (
    <PageShell title={t("editTitle")} actions={<Link href="/admin/sponsors" className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("back")}</Link>}>
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
        <SponsorForm id={row.id} created={created} defaults={{ name: row.name, websiteUrl: row.websiteUrl ?? "", level: row.level, weight: String(row.weight), sortOrder: String(row.sortOrder), active: row.active, logoUrl: row.logoUrl }} />
        <Card className="space-y-3">
          <CardTitle>{t("cover")}</CardTitle>
          <CoverUpload endpoint={`/api/admin/sponsors/${row.id}/logo`} image={row.logoUrl} ns="admin.sponsors" logo />
        </Card>
      </div>
    </PageShell>
  );
}
