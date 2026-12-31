import type { MetadataRoute } from "next";
import { getEnv } from "@/lib/env";

export const dynamic = "force-dynamic";

const PRIVATE = ["/admin", "/organizer", "/me", "/api"];

/**
 * Search engines and AI answer engines (ChatGPT search, Perplexity, Claude, Google AI, Apple) may
 * read every public page, so the site can be found and quoted. A crawler that has its own group
 * ignores the `*` group, so each group repeats the private paths.
 */
const ANSWER_ENGINES = ["OAI-SearchBot", "ChatGPT-User", "GPTBot", "PerplexityBot", "Perplexity-User", "ClaudeBot", "Claude-SearchBot", "Claude-User", "Google-Extended", "Applebot-Extended", "Bingbot", "Googlebot"];

export default async function robots(): Promise<MetadataRoute.Robots> {
  const base = (await getEnv()).AUTH_URL.replace(/\/$/, "");
  return {
    rules: [{ userAgent: "*", allow: "/", disallow: PRIVATE }, { userAgent: ANSWER_ENGINES, allow: "/", disallow: PRIVATE }],
    sitemap: `${base}/sitemap.xml`,
  };
}
