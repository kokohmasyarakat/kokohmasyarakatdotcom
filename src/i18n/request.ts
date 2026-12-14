import { cookies } from "next/headers";
import { getRequestConfig } from "next-intl/server";

export const LOCALES = ["id", "en"] as const;
export type AppLocale = (typeof LOCALES)[number];
export const DEFAULT_LOCALE: AppLocale = "en";

// No locale in the URL: the choice lives in a `locale` cookie, English by default.
export default getRequestConfig(async () => {
  const value = (await cookies()).get("locale")?.value;
  const locale: AppLocale = value === "id" ? "id" : DEFAULT_LOCALE;
  return {
    locale,
    timeZone: "Asia/Jakarta",
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
