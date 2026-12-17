import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { ResetPasswordForm } from "@/components/auth/password-forms";
import { PageShell } from "@/components/page";
import { Card } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/field";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth.reset"))("title"), robots: { index: false } };
}

export default async function ResetPasswordPage({ searchParams }: { searchParams: Promise<{ token?: string; error?: string; invite?: string }> }) {
  const { token, error, invite } = await searchParams;
  const t = await getTranslations("auth.reset");
  return (
    <PageShell title={invite ? t("inviteTitle") : t("title")} narrow>
      <Card>
        {token && !error ? <ResetPasswordForm token={token} /> : <FormMessage kind="error">{t("invalid")}</FormMessage>}
      </Card>
    </PageShell>
  );
}
