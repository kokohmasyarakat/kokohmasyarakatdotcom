import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ForgotPasswordForm } from "@/components/auth/password-forms";
import { PageShell } from "@/components/page";
import { Card } from "@/components/ui/card";
import { authPageProps } from "@/lib/auth-page";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth.forgot"))("title"), robots: { index: false } };
}

export default async function ForgotPasswordPage() {
  const t = await getTranslations("auth.forgot");
  const { siteKey } = await authPageProps();
  return (
    <PageShell title={t("title")} narrow>
      <Card>
        <ForgotPasswordForm siteKey={siteKey} />
        <p className="mt-4 text-sm text-muted-foreground">{t("noEmail")}</p>
      </Card>
    </PageShell>
  );
}
