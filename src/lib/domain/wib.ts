// Tournament times are entered and shown in WIB (Asia/Jakarta, UTC+7, no daylight saving),
// and stored in UTC. A <input type="datetime-local"> value like "2027-02-14T19:00" is WIB.

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

/** "2027-02-14T19:00" (WIB) to a Date, or null when the value is not a valid local date-time. */
export function parseWibLocal(value: string): Date | null {
  const m = value.trim().match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/);
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1, 6).map(Number) as [number, number, number, number, number];
  const utc = Date.UTC(y, mo - 1, d, h, mi) - WIB_OFFSET_MS;
  const check = new Date(utc + WIB_OFFSET_MS);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  if (h > 23 || mi > 59) return null;
  return new Date(utc);
}

/** A Date to the "YYYY-MM-DDTHH:mm" WIB value a datetime-local input expects. */
export function toWibLocal(date: Date | number | null | undefined) {
  if (date === null || date === undefined) return "";
  const d = new Date((typeof date === "number" ? date : date.getTime()) + WIB_OFFSET_MS);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}T${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
}
