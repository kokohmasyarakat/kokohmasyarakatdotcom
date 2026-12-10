export const APP_TIMEZONE = "Asia/Jakarta";
export type Locale = "id" | "en";

const localeTag = (locale: Locale) => (locale === "id" ? "id-ID" : "en-GB");

/** "Sabtu, 14 Feb 2027, 19.00 WIB" in Indonesian, "Saturday, 14 Feb 2027, 19:00 WIB" in English. */
export function formatDateTime(date: Date | number, locale: Locale = "id") {
  const d = typeof date === "number" ? new Date(date) : date;
  const parts = new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: APP_TIMEZONE,
    weekday: "long",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const sep = locale === "id" ? "." : ":";
  const month = get("month").replace(/\.$/, "");
  return `${get("weekday")}, ${get("day")} ${month} ${get("year")}, ${get("hour")}${sep}${get("minute")} WIB`;
}

export function formatDate(date: Date | number, locale: Locale = "id") {
  const d = typeof date === "number" ? new Date(date) : date;
  return new Intl.DateTimeFormat(localeTag(locale), {
    timeZone: APP_TIMEZONE,
    day: "numeric",
    month: "short",
    year: "numeric",
  })
    .format(d)
    .replace(/\./g, "");
}

/** Integer IDR to "Rp 50.000". */
export function formatIdr(amount: number) {
  if (!Number.isInteger(amount)) throw new Error("IDR amounts must be integers");
  const sign = amount < 0 ? "-" : "";
  const digits = Math.abs(amount)
    .toString()
    .replace(/\B(?=(\d{3})+(?!\d))/g, ".");
  return `${sign}Rp ${digits}`;
}
