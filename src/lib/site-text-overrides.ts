import "server-only";
import { eq } from "drizzle-orm";
import { siteTexts } from "@/db/schema";
import type { AppLocale } from "@/i18n/request";
import { getDb } from "@/lib/queries";

/** Admin overrides for one locale, keyed by message key. Empty when the table is unreachable. */
export async function textOverrides(locale: AppLocale): Promise<Record<string, string>> {
  try {
    const rows = await (await getDb()).select({ key: siteTexts.key, value: siteTexts.value }).from(siteTexts).where(eq(siteTexts.locale, locale));
    return Object.fromEntries(rows.map((r) => [r.key, r.value]));
  } catch (e) {
    // Never take the site down over an override: fall back to the default text.
    console.warn("[site-texts] overrides unavailable", e);
    return {};
  }
}
