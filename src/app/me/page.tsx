import type { Metadata } from "next";
import { getTranslations } from "next-intl/server";
import { AvatarUpload } from "@/components/me/avatar-upload";
import { ProfileForm } from "@/components/me/profile-form";
import { PageShell } from "@/components/page";
import { Card, CardTitle } from "@/components/ui/card";
import { requireUser } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("me"))("profileTitle"), robots: { index: false } };
}

export default async function ProfilePage() {
  const { user } = await requireUser("/me");
  const t = await getTranslations("me");
  return (
    <PageShell title={t("profileTitle")}>
      <Card className="space-y-4">
        <CardTitle>{t("avatar")}</CardTitle>
        <AvatarUpload image={user.image ?? null} initial={user.displayName.slice(0, 1).toUpperCase()} />
      </Card>
      <Card>
        <ProfileForm
          defaults={{ name: user.name, displayName: user.displayName, phone: user.phone ?? "", city: user.city ?? "" }}
        />
      </Card>
    </PageShell>
  );
}
