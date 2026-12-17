import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ChangeEmailForm, ChangePasswordForm, DeleteAccountForm } from "@/components/me/settings-forms";
import { ConsentSettingsLink } from "@/components/consent/consent-banner";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("me"))("settingsTitle"), robots: { index: false } };
}

export default async function SettingsPage() {
  await requireUser("/me/settings");
  const t = await getTranslations("me");
  return (
    <PageShell title={t("settingsTitle")}>
      <Card className="space-y-4">
        <CardTitle>{t("changePassword")}</CardTitle>
        <ChangePasswordForm />
      </Card>
      <Card className="space-y-4">
        <CardTitle>{t("changeEmail")}</CardTitle>
        <ChangeEmailForm />
      </Card>
      <Card className="space-y-3">
        <CardTitle>{t("dataTitle")}</CardTitle>
        <p className="text-sm text-muted-foreground">{t("dataBody")}</p>
        <div className="flex flex-wrap gap-2">
          <a href="/api/me/export" download className={buttonVariants({ variant: "outline", size: "sm" })}>{t("dataDownload")}</a>
          <ConsentSettingsLink label={t("dataCookies")} className={buttonVariants({ variant: "outline", size: "sm" })} />
        </div>
      </Card>
      <Card className="space-y-4 border-danger/40">
        <CardTitle className="text-danger">{t("deleteTitle")}</CardTitle>
        <DeleteAccountForm />
      </Card>
    </PageShell>
  );
}
