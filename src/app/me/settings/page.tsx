import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ChangeEmailForm, ChangePasswordForm, DeleteAccountForm } from "@/components/me/settings-forms";
import { PageShell } from "@/components/page";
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
      <Card className="space-y-4 border-danger/40">
        <CardTitle className="text-danger">{t("deleteTitle")}</CardTitle>
        <DeleteAccountForm />
      </Card>
    </PageShell>
  );
}
