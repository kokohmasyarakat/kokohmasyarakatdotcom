"use server";

import { revalidatePath } from "next/cache";
import { createDb } from "@/db";
import { auditEntry } from "@/lib/audit";
import { formValues, type FormState } from "@/lib/domain/forms";
import { getEnv } from "@/lib/env";
import { requireAdmin } from "@/lib/session";
import { putSettingStatement, searchConsoleSettings, seoSettings, trackingSettings } from "@/lib/settings";

/** Saves the tracking, Search Console and SEO settings together. Admin only, audited. */
export async function saveSettings(_prev: FormState, fd: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const values = formValues(fd);
  const v = (k: string) => String(fd.get(k) ?? "").trim();
  const errors: Record<string, string> = {};
  const parse = <T,>(r: { success: true; data: T } | { success: false; error: { issues: { path: PropertyKey[] }[] } }) => {
    if (r.success) return r.data;
    for (const i of r.error.issues) errors[String(i.path[0])] = "invalid";
    return null;
  };
  const tracking = parse(trackingSettings.safeParse({ metaPixelId: v("metaPixelId"), ga4Id: v("ga4Id").toUpperCase(), googleAdsId: v("googleAdsId").toUpperCase(), googleAdsSignupLabel: v("googleAdsSignupLabel"), googleAdsEntryLabel: v("googleAdsEntryLabel"), tiktokPixelId: v("tiktokPixelId").toUpperCase() }));
  // Google gives the whole tag; keep only its content value.
  const verification = /content="([^"]+)"/.exec(v("verification"))?.[1] ?? v("verification");
  const searchConsole = parse(searchConsoleSettings.safeParse({ verification, property: v("property") }));
  const seo = parse(seoSettings.safeParse({ primaryKeyword: v("primaryKeyword"), sameAs: v("sameAs").split(/\s+/).filter(Boolean), contactEmail: v("contactEmail") }));
  if (!tracking || !searchConsole || !seo) return { ok: false, errors, values };
  const env = await getEnv();
  const db = createDb(env.DB);
  await env.DB.batch([putSettingStatement(env.DB, "tracking", tracking), putSettingStatement(env.DB, "searchConsole", searchConsole), putSettingStatement(env.DB, "seo", seo)]);
  await db.batch([auditEntry(db, { actorUserId: user.id, action: "settings.updated", entityType: "settings", entityId: "site", after: { tracking, searchConsole, seo } })]);
  revalidatePath("/", "layout");
  return { ok: true, errors: {} };
}
