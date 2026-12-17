import "server-only";
import { and, desc, eq } from "drizzle-orm";
import { cache } from "react";
import { contentPages } from "@/db/schema";
import { getDb } from "@/lib/queries";
import { getSession } from "@/lib/session";
import { isAdmin } from "@/lib/master-admin";

/**
 * The page for a public route: the published one, or for an admin a draft (shown with a notice),
 * so the owner can review text such as the privacy draft before publishing. Null when unavailable.
 */
export const getContentPage = cache(async (slug: string, kind?: "page" | "post") => {
  try {
    const row = await (await getDb()).select().from(contentPages).where(eq(contentPages.slug, slug)).get();
    if (!row || (kind && row.kind !== kind)) return null;
    if (row.status === "published") return { page: row, draft: false };
    const session = await getSession();
    return isAdmin(session?.user) ? { page: row, draft: true } : null;
  } catch (e) {
    console.warn("[content] page unavailable", e);
    return null;
  }
});

export async function listPublishedPosts(limit = 50) {
  return (await getDb())
    .select()
    .from(contentPages)
    .where(and(eq(contentPages.kind, "post"), eq(contentPages.status, "published")))
    .orderBy(desc(contentPages.publishedAt))
    .limit(limit);
}

export async function listPublishedContent() {
  return (await getDb()).select().from(contentPages).where(eq(contentPages.status, "published"));
}
