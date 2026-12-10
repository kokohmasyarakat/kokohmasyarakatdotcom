import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { getSession } from "@/lib/session";

// Phase 1: the sections show their empty states. Phases 2 to 4 fill them from the database.
export default async function HomePage() {
  const t = await getTranslations("home");
  const session = await getSession();

  return (
    <div className="space-y-8">
      <section className="rounded-[var(--radius-card)] bg-foreground px-6 py-10 text-white sm:px-10 sm:py-14">
        <h1 className="max-w-xl text-3xl font-bold leading-tight sm:text-4xl">{t("heroTitle")}</h1>
        <p className="mt-3 max-w-xl text-stone-300">{t("heroBody")}</p>
        {!session && (
          <div className="mt-6 flex flex-wrap gap-3">
            <Link href="/register" className={buttonVariants()}>{t("ctaRegister")}</Link>
          </div>
        )}
      </section>
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardTitle className="mb-4">{t("nextTournament")}</CardTitle>
          <EmptyState>{t("emptyNext")}</EmptyState>
        </Card>
        <Card>
          <CardTitle className="mb-4">{t("openRegistrations")}</CardTitle>
          <EmptyState>{t("emptyOpen")}</EmptyState>
        </Card>
        <Card>
          <CardTitle className="mb-4">{t("leaderboardTop")}</CardTitle>
          <EmptyState>{t("emptyLeaderboard")}</EmptyState>
        </Card>
        <Card>
          <CardTitle className="mb-4">{t("latestResults")}</CardTitle>
          <EmptyState>{t("emptyResults")}</EmptyState>
        </Card>
      </div>
    </div>
  );
}
