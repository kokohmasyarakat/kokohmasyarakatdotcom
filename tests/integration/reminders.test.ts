import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { EmailMessage } from "@/lib/email/send";
import { sendDueReminders } from "@/lib/reminders";
import { freshD1 } from "./d1";

let d1: D1Database;
let close: () => Promise<void>;
const now = Date.UTC(2027, 2, 1, 3, 0);
const hour = 3_600_000;

beforeAll(async () => {
  ({ d1, close } = await freshD1(5));
  const t = (id: string, startsIn: number, status = "registration_closed", fee: number | null = null) =>
    d1.prepare(`INSERT INTO tournaments (id, name, slug, starts_at, status, entry_fee_amount, points_multiplier, is_online, venue_name, waitlist_enabled, requires_approval, created_at, updated_at)
                VALUES (?1, ?1, ?1, ?2, ?3, ?4, 100, 0, 'GOR', 1, 0, 0, 0)`).bind(id, now + startsIn, status, fee);
  const r = (tid: string, uid: string, status = "confirmed", pay = "not_required") =>
    d1.prepare("INSERT INTO registrations (id, tournament_id, user_id, status, payment_status, created_at, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, 0, 0)").bind(crypto.randomUUID(), tid, uid, status, pay);
  await d1.batch([
    t("soon", 20 * hour, "registration_closed", 25000),
    t("later", 30 * hour),
    t("cancelled", 5 * hour, "cancelled"),
    t("draft", 5 * hour, "draft"),
    r("soon", "u0", "confirmed", "unpaid"), r("soon", "u1"), r("soon", "u2", "waitlisted"), r("soon", "u3", "withdrawn"),
    r("later", "u0"), r("cancelled", "u0"), r("draft", "u0"),
  ]);
}, 60_000);
afterAll(async () => close?.());

describe("24 hour reminders", () => {
  it("emails confirmed players of tournaments starting within 24 hours, once", async () => {
    const sent: EmailMessage[] = [];
    const env = { DB: d1, AUTH_URL: "https://kokohmasyarakat.com", EMAIL_PROVIDER: "log", APP_ENV: "test" } as never;
    const send = async (_e: unknown, m: EmailMessage) => void sent.push(m);

    const first = await sendDueReminders(env, now, send);
    expect(first).toEqual({ tournaments: 1, emails: 2 });
    expect(sent.map((m) => m.to).sort()).toEqual(["u0@example.com", "u1@example.com"]);
    expect(sent.find((m) => m.to === "u0@example.com")?.text).toContain("Rp");
    expect(sent.find((m) => m.to === "u1@example.com")?.text).not.toContain("Rp");

    // Overlapping and later runs do not send it again.
    const again = await Promise.all([sendDueReminders(env, now + 1, send), sendDueReminders(env, now + 15 * 60_000, send)]);
    expect(again.map((r) => r.emails)).toEqual([0, 0]);

    // The later tournament comes due 7 hours on.
    expect(await sendDueReminders(env, now + 7 * hour, send)).toEqual({ tournaments: 1, emails: 1 });
    expect(sent).toHaveLength(3);
  });
});
