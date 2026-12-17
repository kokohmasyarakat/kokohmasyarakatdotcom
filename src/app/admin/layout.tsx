import type { Metadata } from "next";
import { NextIntlClientProvider } from "next-intl";
import { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { AdminNav } from "@/components/admin/admin-nav";
import { requireAdmin } from "@/lib/session";

export const metadata: Metadata = { robots: { index: false, follow: false } };

// The role check runs here for every admin page, and again inside every admin action and route.
export default async function AdminLayout({ children }: { children: ReactNode }) {
  await requireAdmin();
  const t = await getTranslations("admin.nav");
  return (
    // Without a messages prop this provider passes every message (the root layout passes only the public ones).
    <NextIntlClientProvider>
      <div className="space-y-6">
        <AdminNav
          labels={{
            dashboard: t("dashboard"), series: t("series"), tournaments: t("tournaments"), users: t("users"), sponsors: t("sponsors"), pages: t("pages"), content: t("content"),
            analytics: t("analytics"), audiences: t("audiences"), seo: t("seo"), settings: t("settings"), audit: t("audit"),
          }}
        />
        {children}
      </div>
    </NextIntlClientProvider>
  );
}
