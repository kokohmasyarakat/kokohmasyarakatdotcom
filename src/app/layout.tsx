import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getTranslations } from "next-intl/server";
import { Suspense, type ReactNode } from "react";
import { ConsentBanner, ConsentSettingsLink } from "@/components/consent/consent-banner";
import { Tracker } from "@/components/consent/tracker";
import { SiteHeader } from "@/components/site-header";
import { VerifyBanner } from "@/components/verify-banner";
import { getEnv } from "@/lib/env";
import { SITE_ALT_LOCALE, SITE_LOCALE, SITE_NAME } from "@/lib/seo";
import { getSession } from "@/lib/session";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("meta");
  const env = await getEnv();
  return {
    metadataBase: new URL(env.AUTH_URL),
    applicationName: SITE_NAME,
    title: { default: t("title"), template: `%s | ${SITE_NAME}` },
    description: t("description"),
    category: "sports",
    formatDetection: { telephone: false, email: false, address: false },
    // Pages override these through pageMetadata(); pages without their own (auth, account) keep them.
    openGraph: { siteName: SITE_NAME, type: "website", locale: SITE_LOCALE, alternateLocale: [SITE_ALT_LOCALE], title: SITE_NAME, description: t("description") },
    twitter: { card: "summary_large_image" },
    icons: {
      icon: [{ url: "/favicon.ico", sizes: "32x32" }, { url: "/icon.svg", type: "image/svg+xml" }],
      apple: [{ url: "/apple-touch-icon.png", sizes: "180x180" }],
    },
    manifest: "/manifest.webmanifest",
    alternates: { types: { "text/plain": "/llms.txt" } },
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
              <Link href="/about" className="hover:underline">{t("about")}</Link>
              <Link href="/faq" className="hover:underline">{t("faq")}</Link>
              <Link href="/news" className="hover:underline">{t("news")}</Link>
              <Link href="/rules" className="hover:underline">{t("rules")}</Link>
              <Link href="/privacy" className="hover:underline">{t("privacy")}</Link>
              <Link href="/terms" className="hover:underline">{t("terms")}</Link>
              <a href="mailto:kokoh.masyarakat@gmail.com" className="hover:underline">{t("contact")}</a>
              <ConsentSettingsLink label={t("cookies")} />
            </div>
          </footer>
          <ConsentBanner />
          <Suspense fallback={null}>
            <Tracker />
          </Suspense>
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
