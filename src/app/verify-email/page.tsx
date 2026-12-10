import type { Metadata } from "next";
import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { PageShell } from "@/components/page";
import { buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { FormMessage } from "@/components/ui/field";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth.verify"))("title"), robots: { index: false } };
}

// Better Auth's /api/auth/verify-email redirects here, adding ?error=... when the token is bad.
export default async function VerifyEmailPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  const t = await getTranslations("auth.verify");
  return (
    <PageShell title={t("title")} narrow>
      <Card className="space-y-4">
        <FormMessage kind={error ? "error" : "success"}>{error ? t("failed") : t("success")}</FormMessage>
        <Link href={error ? "/login" : "/"} className={buttonVariants()}>{t("continue")}</Link>
      </Card>
    </PageShell>
  );
}
