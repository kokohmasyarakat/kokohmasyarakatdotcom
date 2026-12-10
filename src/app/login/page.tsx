import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { safeNext } from "@/components/auth/shared";
import { PageShell } from "@/components/page";
import { Card } from "@/components/ui/card";
import { authPageProps } from "@/lib/auth-page";
import { getSession } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth.login"))("title"), robots: { index: false } };
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ next?: string }> }) {
  const next = safeNext((await searchParams).next);
  if (await getSession()) redirect(next);
  const t = await getTranslations("auth.login");
  return (
    <PageShell title={t("title")} narrow>
      <Card>
        <LoginForm {...await authPageProps()} next={next} />
      </Card>
    </PageShell>
  );
}
