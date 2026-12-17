import { initOpenNextCloudflareForDev } from "@opennextjs/cloudflare";
import type { NextConfig } from "next";
import createNextIntlPlugin from "next-intl/plugin";

const isDev = process.env.NODE_ENV === "development";

const ADS = {
  script: "https://www.googletagmanager.com https://connect.facebook.net https://analytics.tiktok.com",
  img: "https://www.facebook.com https://www.google-analytics.com https://www.googletagmanager.com https://googleads.g.doubleclick.net https://www.google.com https://www.google.co.id https://analytics.tiktok.com",
  connect:
    "https://www.google-analytics.com https://*.google-analytics.com https://*.analytics.google.com https://www.googletagmanager.com https://googleads.g.doubleclick.net https://www.google.com https://www.facebook.com https://connect.facebook.net https://analytics.tiktok.com https://*.tiktok.com",
  frame: "https://td.doubleclick.net https://www.googletagmanager.com",
};

const csp = [
  "default-src 'self'",
  // Next.js needs inline scripts for hydration; Turnstile and Web Analytics load from Cloudflare.
  // Google, Meta and TikTok tags load only after marketing consent (src/components/consent/tracker.tsx).
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://challenges.cloudflare.com https://static.cloudflareinsights.com ${ADS.script}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: https://media.kokohmasyarakat.com https://lh3.googleusercontent.com ${ADS.img}`,
  "font-src 'self'",
  `connect-src 'self' https://cloudflareinsights.com ${ADS.connect}`,
  `frame-src https://challenges.cloudflare.com ${ADS.frame}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self' https://accounts.google.com",
  "object-src 'none'",
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: csp },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  images: { unoptimized: true },
  // Sponsor logos (up to 2 MB) are sent with the sponsor form.
  experimental: { serverActions: { bodySizeLimit: "3mb" } },
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
};

export default createNextIntlPlugin("./src/i18n/request.ts")(nextConfig);

// Gives `next dev` the local D1, R2, KV and Queue bindings from wrangler.jsonc.
if (isDev) initOpenNextCloudflareForDev();
