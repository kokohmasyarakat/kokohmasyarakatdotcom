import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { deleteContentPage } from "@/app/admin/pages/actions";
import { ContentPageForm } from "@/components/admin/content-page-form";
import { DeleteWithConfirm } from "@/components/admin/delete-with-confirm";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { contentPages } from "@/db/schema";
import { contentPath, formatFaqText } from "@/lib/content";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function EditContentPage({ params, searchParams }: PageProps<"/admin/pages/[id]">) {
  await requireAdmin();
  const { id } = await params;
  const p = await (await getDb()).select().from(contentPages).where(eq(contentPages.id, id)).get();
  if (!p) notFound();
  const t = await getTranslations("admin.pages");
  const defaults = {
    slug: p.slug, kind: p.kind, status: p.status, titleEn: p.titleEn, titleId: p.titleId, bodyEn: p.bodyEn, bodyId: p.bodyId,
    seoTitleEn: p.seoTitleEn ?? "", seoTitleId: p.seoTitleId ?? "", seoDescriptionEn: p.seoDescriptionEn ?? "", seoDescriptionId: p.seoDescriptionId ?? "",
    ogImageUrl: p.ogImageUrl ?? "", indexable: p.indexable ? "on" : "",
    faqEn: formatFaqText(p.faq.map((f) => ({ q: f.qEn, a: f.aEn })).filter((f) => f.q)),
    faqId: formatFaqText(p.faq.map((f) => ({ q: f.qId, a: f.aId })).filter((f) => f.q)),
  };
  return (
    <PageShell
      wide
      title={p.titleEn}
      actions={
        <>
          <Link href="/admin/pages" className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("back")}</Link>
          <Link href={contentPath(p)} className={buttonVariants({ variant: "outline", size: "sm" })}>{t("view")}</Link>
        </>
      }
    >
      <ContentPageForm id={p.id} defaults={defaults} created={(await searchParams).created === "1"} />
      <DeleteWithConfirm label={t("delete")} warning={t("deleteWarning")} action={deleteContentPage.bind(null, p.id)} />
    </PageShell>
  );
}
