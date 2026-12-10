import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";

export const LOCALES = ["id", "en"] as const;
export type AppLocale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: AppLocale = "id";

// No locale in the URL: the choice lives in a `locale` cookie, Bahasa Indonesia by default.
export default getRequestConfig(async () => {
  const value = (await cookies()).get("locale")?.value;
  const locale: AppLocale = value === "en" ? "en" : DEFAULT_LOCALE;
  return {
    locale,
    timeZone: "Asia/Jakarta",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
