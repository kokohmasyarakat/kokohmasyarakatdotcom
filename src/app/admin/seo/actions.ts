"use server";

import { revalidatePath } from "next/cache";
import { createDb } from "@/db";
import { auditEntry } from "@/lib/audit";
import { getEnv } from "@/lib/env";
import { auditSite, SEO_AUDIT_KEY } from "@/lib/seo-audit";
import { requireAdmin } from "@/lib/session";
import { getSetting, putSettingStatement } from "@/lib/settings";


/** Crawls the public site as a search engine would and stores the result for /admin/seo. */
export async function runSeoAudit(): Promise<{ ok: boolean }> {
  const { user } = await requireAdmin();
  const env = await getEnv();
  const origin = env.AUTH_URL.replace(/\/$/, "");
  // In a deployed Worker a fetch to its own domain goes through the service binding.
  const self = env.APP_ENV !== "development" ? env.WORKER_SELF_REFERENCE : null;
  const fetchPage = async (path: string) => {
    const req = new Request(`${origin}${path}`, { headers: { "user-agent": "Mozilla/5.0 (compatible; KokohSeoCheck/1.0)" }, redirect: "manual" });
    const res = self ? await self.fetch(req) : await fetch(req);
    return { status: res.status, text: await res.text() };
  };
  const [seo, gsc] = await Promise.all([getSetting(env.DB, "seo"), getSetting(env.DB, "searchConsole")]);
  try {
    const result = await auditSite(fetchPage, origin, { primaryKeyword: seo.primaryKeyword, sameAs: seo.sameAs.length > 0, contact: !!seo.contactEmail, verified: !!gsc.verification });
    const db = createDb(env.DB);
    await env.DB.batch([putSettingStatement(env.DB, SEO_AUDIT_KEY, result)]);
    await db.batch([auditEntry(db, { actorUserId: user.id, action: "seo.checked", entityType: "seo", entityId: "site", after: { pages: result.pages.length } })]);
  } catch (e) {
    console.error("[seo] check failed", e);
    return { ok: false };
  }
  revalidatePath("/admin/seo");
  return { ok: true };
}
