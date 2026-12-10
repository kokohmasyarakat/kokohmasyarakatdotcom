import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import type { ReactNode } from "react";
import { SiteHeader } from "@/components/site-header";
import { VerifyBanner } from "@/components/verify-banner";
import { getEnv } from "@/lib/env";
import { getSession } from "@/lib/session";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  const env = await getEnv();
  return {
    metadataBase: new URL(env.AUTH_URL),
    title: { default: t("title"), template: `%s | ${t("title")}` },
    description: t("description"),
    openGraph: { siteName: t("title"), type: "website", locale: "id_ID", alternateLocale: ["en_GB"] },
  };
}

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#b91c1c" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const t = await getTranslations("footer");
  const session = await getSession();
  const env = await getEnv();

  return (
    <html lang={locale}>
      <body className="flex min-h-dvh flex-col">
        <NextIntlClientProvider>
          <SiteHeader />
          {session && !session.user.emailVerified && <VerifyBanner email={session.user.email} />}
          <main className="mx-auto w-full max-w-5xl flex-1 px-4 py-8">{children}</main>
          <footer className="border-t border-border bg-surface">
            <div className="mx-auto flex max-w-5xl flex-wrap gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground">
              <span>© {new Date().getFullYear()} Kokoh Masyarakat</span>
              <Link href="/rules" className="hover:underline">{t("rules")}</Link>
              <Link href="/privacy" className="hover:underline">{t("privacy")}</Link>
              <Link href="/terms" className="hover:underline">{t("terms")}</Link>
            </div>
          </footer>
        </NextIntlClientProvider>
        {env.CF_ANALYTICS_TOKEN && (
          <script
            defer
            src="https://static.cloudflareinsights.com/beacon.min.js"
            data-cf-beacon={JSON.stringify({ token: env.CF_ANALYTICS_TOKEN })}
          />
        )}
      </body>
    </html>
  );
}
