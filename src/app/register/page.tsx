import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { RegisterForm } from "@/components/auth/register-form";
import { PageShell } from "@/components/page";
import { Card } from "@/components/ui/card";
import { authPageProps } from "@/lib/auth-page";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("auth.register"))("title") };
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
