import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { redirect } from "next/navigation";
import { LoginForm } from "@/components/auth/login-form";
import { safeNext } from "@/lib/safe-next";
import { PageShell } from "@/components/page";
import { Card } from "@/components/ui/card";
import { authPageProps } from "@/lib/auth-page";
import { getSession } from "@/lib/session";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  return pageMetadata({ title: (await getTranslations("auth.login"))("title"), path: "/login", noindex: true });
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
