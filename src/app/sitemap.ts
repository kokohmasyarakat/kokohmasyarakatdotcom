import { ne } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { createDb } from "@/db";
import { series, tournaments } from "@/db/schema";
import { getEnv } from "@/lib/env";

// Built per request from D1, so new tournaments appear without a deploy. Drafts are left out.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const env = await getEnv();
  const base = env.AUTH_URL.replace(/\/$/, "");
  const db = createDb(env.DB);
  const [ts, ss] = await Promise.all([
    db.select({ slug: tournaments.slug, updatedAt: tournaments.updatedAt }).from(tournaments).where(ne(tournaments.status, "draft")),
    db.select({ slug: series.slug, updatedAt: series.updatedAt }).from(series).where(ne(series.status, "draft")),
  ]);
  return [
    ...["", "/tournaments", "/about", "/rules", "/privacy", "/terms"].map((path) => ({ url: `${base}${path}` })),
    ...ts.map((t) => ({ url: `${base}/tournaments/${t.slug}`, lastModified: t.updatedAt })),
    ...ss.map((s) => ({ url: `${base}/series/${s.slug}`, lastModified: s.updatedAt })),
  ];
}
