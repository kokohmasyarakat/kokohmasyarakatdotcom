import { and, eq, isNotNull, isNull, max, ne } from "drizzle-orm";
import type { MetadataRoute } from "next";
import { createDb } from "@/db";
import { contentPages, results, series, tournaments, users } from "@/db/schema";
import { BUILTIN_PAGES, contentPath, isBuiltin } from "@/lib/content";
import { getEnv } from "@/lib/env";
import { idPath } from "@/lib/lang-param";

// Built per request from D1, so new tournaments appear without a deploy. Drafts are left out.
export const dynamic = "force-dynamic";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const env = await getEnv();
  const base = env.AUTH_URL.replace(/\/$/, "");
  const db = createDb(env.DB);
  const [ts, ss, ps, cs] = await Promise.all([
    db.select({ slug: tournaments.slug, updatedAt: tournaments.updatedAt }).from(tournaments).where(ne(tournaments.status, "draft")),
    db.select({ slug: series.slug, updatedAt: series.updatedAt }).from(series).where(ne(series.status, "draft")),
    // Players with at least one published result have a page worth finding.
    db
      .select({ displayName: users.displayName, lastResult: max(results.createdAt) })
      .from(results)
      .innerJoin(users, eq(users.id, results.userId))
      .innerJoin(tournaments, eq(tournaments.id, results.tournamentId))
      .where(and(isNull(users.deletedAt), isNotNull(tournaments.resultsPublishedAt), ne(tournaments.status, "draft")))
      .groupBy(users.id),
    db.select({ slug: contentPages.slug, kind: contentPages.kind, indexable: contentPages.indexable, updatedAt: contentPages.updatedAt }).from(contentPages).where(eq(contentPages.status, "published")),
  ]);
  // A built-in page switched to noindex in /admin/pages leaves the sitemap too.
  const hidden = new Set(cs.filter((c) => !c.indexable).map((c) => contentPath(c)));
  // Each page in both languages (hreflang); see src/lib/lang-param.ts.
  const both = (path: string, lastModified?: Date) => ({
    url: `${base}${path}`,
    lastModified,
    alternates: { languages: { en: `${base}${path || "/"}`, id: `${base}${idPath(path || "/")}` } },
  });
  return [
    ...["", "/tournaments", "/register", "/news", ...Object.values(BUILTIN_PAGES)].filter((p) => !hidden.has(p)).map((path) => both(path)),
    ...cs.filter((c) => c.indexable && !isBuiltin(c.slug)).map((c) => both(contentPath(c), c.updatedAt)),
    ...ts.map((t) => both(`/tournaments/${t.slug}`, t.updatedAt)),
    ...ss.map((s) => both(`/series/${s.slug}`, s.updatedAt)),
    ...ps.map((p) => both(`/players/${encodeURIComponent(p.displayName)}`, p.lastResult ?? undefined)),
  ];
}
