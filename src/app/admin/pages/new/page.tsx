import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { ContentPageForm } from "@/components/admin/content-page-form";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { isBuiltin } from "@/lib/content";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function NewContentPage({ searchParams }: PageProps<"/admin/pages/new">) {
  await requireAdmin();
  const t = await getTranslations("admin.pages");
  const slug = String((await searchParams).slug ?? "");
  const kind = String((await searchParams).kind ?? "page");
  return (
    <PageShell wide title={t("newTitle")} actions={<Link href="/admin/pages" className={buttonVariants({ variant: "ghost", size: "sm" })}>{t("back")}</Link>}>
      <ContentPageForm id={null} defaults={{ slug: isBuiltin(slug) ? slug : "", kind: kind === "post" ? "post" : "page", status: "draft", indexable: "on" }} />
    </PageShell>
  );
}
