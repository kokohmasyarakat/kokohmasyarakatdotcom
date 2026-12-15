"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { siteTexts } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import type { FormState } from "@/lib/domain/forms";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";
import { EDITABLE_TEXTS } from "@/lib/site-text";
import { defaultText } from "@/lib/site-text-defaults";

const MAX = 5000;

/**
 * Saves the site text form. Fields are named "<locale>:<key>". Text equal to the default, or left
 * empty, removes the override so the default shows again.
 */
export async function saveSiteTexts(_prev: FormState, fd: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const db = await getDb();
  const values: Record<string, string> = {};
  const errors: Record<string, string> = {};
  const ops = [];
  for (const locale of ["en", "id"] as const) {
    for (const key of EDITABLE_TEXTS) {
      const field = `${locale}:${key}`;
      const raw = fd.get(field);
      const value = typeof raw === "string" ? raw.replace(/\r\n/g, "\n").trim() : "";
      values[field] = value;
      if (value.length > MAX) errors[field] = "tooLong";
      const where = and(eq(siteTexts.locale, locale), eq(siteTexts.key, key));
      ops.push(
        value === "" || value === defaultText(locale, key)
          ? db.delete(siteTexts).where(where)
          : db.insert(siteTexts).values({ locale, key, value }).onConflictDoUpdate({ target: [siteTexts.locale, siteTexts.key], set: { value, updatedAt: new Date() } }),
      );
    }
  }
  if (Object.keys(errors).length) return { ok: false, errors, values };
  const batch = [...ops, auditEntry(db, { actorUserId: user.id, action: "site_texts.updated", entityType: "site_texts", entityId: "site", after: values })];
  await db.batch(batch as [(typeof batch)[number], ...typeof batch]);
  revalidatePath("/", "layout");
  return { ok: true, errors: {} };
}
