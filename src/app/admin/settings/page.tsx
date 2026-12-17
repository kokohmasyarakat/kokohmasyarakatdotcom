import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { SettingsForm } from "@/components/admin/settings-form";
import { PageShell } from "@/components/page";
import { getEnv } from "@/lib/env";
import { requireAdmin } from "@/lib/session";
import { getSetting } from "@/lib/settings";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

export default async function SettingsPage() {
  await requireAdmin();
  const t = await getTranslations("admin.settings");
  const env = (await getEnv()) as Awaited<ReturnType<typeof getEnv>> & { META_CAPI_TOKEN?: string; GSC_SERVICE_ACCOUNT_JSON?: string };
  const [tracking, searchConsole, seo] = await Promise.all([getSetting(env.DB, "tracking"), getSetting(env.DB, "searchConsole"), getSetting(env.DB, "seo")]);
  const defaults = { ...tracking, ...searchConsole, primaryKeyword: seo.primaryKeyword, contactEmail: seo.contactEmail, sameAs: seo.sameAs.join("\n") };
  return (
    <PageShell wide title={t("title")}>
      <SettingsForm defaults={defaults} secrets={{ metaCapi: !!env.META_CAPI_TOKEN, gsc: !!env.GSC_SERVICE_ACCOUNT_JSON }} />
    </PageShell>
  );
}
