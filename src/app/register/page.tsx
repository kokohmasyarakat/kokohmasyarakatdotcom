import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RegisterForm } from "@/components/auth/register-form";
import { PageShell } from "@/components/page";
import { Card } from "@/components/ui/card";
import { authPageProps } from "@/lib/auth-page";
import { pageMetadata } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const [t, m] = await Promise.all([getTranslations("auth.register"), getTranslations("meta")]);
  return pageMetadata({ title: t("title"), description: m("registerDescription"), path: "/register" });
}

export default async function RegisterPage() {
  const t = await getTranslations("auth.register");
  return (
    <PageShell title={t("title")} narrow>
      <Card>
        <RegisterForm {...await authPageProps()} />
      </Card>
    </PageShell>
  );
}
