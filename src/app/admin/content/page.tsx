import { getTranslations } from "next-intl/server";
import type { Metadata } from "next";
import { SiteTextsForm } from "@/components/admin/site-texts-form";
import { PageShell } from "@/components/page";
import { requireAdmin } from "@/lib/session";
import { EDITABLE_TEXTS } from "@/lib/site-text";
import { textOverrides } from "@/lib/site-text-overrides";
import { defaultText } from "@/lib/site-text-defaults";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function SiteTextsPage() {
  await requireAdmin();
  const t = await getTranslations("admin.content");
  const [en, id] = await Promise.all([textOverrides("en"), textOverrides("id")]);
  const current = { en, id };
  const values: Record<string, string> = {};
  for (const locale of ["en", "id"] as const) for (const key of EDITABLE_TEXTS) values[`${locale}:${key}`] = current[locale][key] ?? defaultText(locale, key);
  return (
    <PageShell wide title={t("title")}>
      <SiteTextsForm values={values} />
    </PageShell>
  );
}
