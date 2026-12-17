import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { NextIntlClientProvider } from "next-intl";
import { getLocale, getMessages, getTranslations } from "next-intl/server";
import localFont from "next/font/local";
import { Suspense, ViewTransition, type ReactNode } from "react";
import { ConsentBanner, ConsentSettingsLink } from "@/components/consent/consent-banner";
import { Tracker } from "@/components/consent/tracker";
import { SiteHeader } from "@/components/site-header";
import { VerifyBanner } from "@/components/verify-banner";
import { getEnv } from "@/lib/env";
import { SITE_ALT_LOCALE, SITE_LOCALE, SITE_NAME } from "@/lib/seo";
import { getSession } from "@/lib/session";
import "./globals.css";

// Self-hosted (Latin subset, SIL Open Font License) so builds never need to reach Google Fonts.
const anton = localFont({ src: "./fonts/anton-400.woff2", weight: "400", variable: "--font-anton", display: "swap" });
const barlow = localFont({
  src: [
    { path: "./fonts/barlow-condensed-500.woff2", weight: "500" },
    { path: "./fonts/barlow-condensed-600.woff2", weight: "600" },
    { path: "./fonts/barlow-condensed-700.woff2", weight: "700" },
  ],
  variable: "--font-barlow",
  display: "swap",
  // Labels and badges only: not preloaded, so the body and headline fonts reach the phone first.
  preload: false,
});
const inter = localFont({
  src: [
    { path: "./fonts/inter-400.woff2", weight: "400" },
    { path: "./fonts/inter-500.woff2", weight: "500" },
    { path: "./fonts/inter-600.woff2", weight: "600" },
    { path: "./fonts/inter-700.woff2", weight: "700" },
  ],
  variable: "--font-inter",
  display: "swap",
});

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

/** Message namespaces that client components outside /admin read (useTranslations in "use client" files). */
const CLIENT_NAMESPACES = ["auth", "consent", "entry", "errors", "join", "me", "nav", "placement", "series", "tournament", "verifyBanner"];

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#07080c" };

export default async function RootLayout({ children }: { children: ReactNode }) {
  const locale = await getLocale();
  const t = await getTranslations("footer");
  const session = await getSession();
  const env = await getEnv();
  const messages = await getMessages();

  return (
    <html lang={locale} className={`${anton.variable} ${barlow.variable} ${inter.variable}`}>
      <body className="flex min-h-dvh flex-col">
        {/* Only the namespaces public client components use go to the browser; every message was ~70 KB
            on every page. Admin pages get all of them from their own provider (admin/layout.tsx). */}
        <NextIntlClientProvider messages={Object.fromEntries(CLIENT_NAMESPACES.filter((k) => k in messages).map((k) => [k, messages[k]]))}>
          <SiteHeader />
          {session && !session.user.emailVerified && <VerifyBanner email={session.user.email} />}
          <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8"><ViewTransition>{children}</ViewTransition></main>
          <footer className="border-t border-border bg-surface/60">
            <div className="mx-auto flex max-w-6xl items-center flex-wrap gap-x-6 gap-y-2 px-4 py-6 text-sm text-muted-foreground">
              <span className="font-cond font-semibold uppercase">© {new Date().getFullYear()} Kokoh <span className="text-brand-hover">Masyarakat</span></span>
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
