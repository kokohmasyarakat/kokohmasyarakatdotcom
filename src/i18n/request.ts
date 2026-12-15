import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";
import { applyOverrides } from "@/lib/site-text";
import { textOverrides } from "@/lib/site-text-overrides";

export const LOCALES = ["id", "en"] as const;
export type AppLocale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: AppLocale = "en";

// No locale in the URL: the choice lives in a `locale` cookie, English by default. An explicit
// locale (getTranslations({ locale }) in OG images and llms.txt) wins over the cookie.
export default getRequestConfig(async ({ locale: requested }) => {
  const value = requested ?? (await cookies()).get("locale")?.value;
  const locale: AppLocale = value === "id" ? "id" : DEFAULT_LOCALE;
  const [messages, overrides] = await Promise.all([import(`../../messages/${locale}.json`).then((m) => m.default), textOverrides(locale)]);
  return { locale, timeZone: "Asia/Jakarta", messages: applyOverrides(messages, overrides) };
});
