// Runs the real registration SQL against a local D1 (Miniflare through wrangler's
// getPlatformProxy), with many players joining at the same moment (BRIEF 5.3 and 11).
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { approveStatement, join, promoteStatement, toWaitlistStatement, withdraw, withdrawUpcoming } from "@/lib/registration";
import { freshD1 } from "./d1";

let d1: D1Database;
let close: () => Promise<void>;
const now = Date.now();
const day = 86_400_000;

beforeAll(async () => {
  ({ d1, close } = await freshD1());
}, 60_000);

afterAll(async () => {
  await close?.();
});

let tid = "";
async function tournament(opts: { capacity: number | null; waitlist?: boolean; approval?: boolean; status?: string; closes?: number | null; fee?: number | null }) {
  tid = crypto.randomUUID();
  await d1
    .prepare(
      `INSERT INTO tournaments (id, name, slug, starts_at, capacity, waitlist_enabled, requires_approval, status, registration_closes_at, entry_fee_amount, points_multiplier, is_online, created_at, updated_at)
       VALUES (?1, 'T', ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, 100, 0, 0, 0)`,
    )
    .bind(tid, now + 10 * day, opts.capacity, opts.waitlist === false ? 0 : 1, opts.approval ? 1 : 0, opts.status ?? "registration_open", opts.closes === undefined ? now + day : opts.closes, opts.fee ?? null)
    .run();
}
const joinAs = (u: number, at = now) => join(d1, { id: crypto.randomUUID(), tournamentId: tid, userId: `u${u}`, note: null, now: at });
const statuses = async () =>
  (await d1.prepare("SELECT user_id, status, waitlist_position, payment_status FROM registrations WHERE tournament_id = ? ORDER BY user_id").bind(tid).all<{ user_id: string; status: string; waitlist_position: number | null; payment_status: string }>()).results;
const count = async (status: string) => (await statuses()).filter((r) => r.status === status).length;

describe("joining under load", () => {
  beforeEach(() => tournament({ capacity: 5 }));

  it("30 players joining at once for 5 places: exactly 5 confirmed, 25 waitlisted in order 1..25", async () => {
    const results = await Promise.all(Array.from({ length: 30 }, (_, i) => joinAs(i)));
    expect(results.every((r) => r !== null)).toBe(true);
    expect(await count("confirmed")).toBe(5);
    expect(await count("waitlisted")).toBe(25);
    const positions = (await statuses()).filter((r) => r.status === "waitlisted").map((r) => r.waitlist_position).sort((a, b) => a! - b!);
    expect(positions).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
  });

  it("the last place goes to exactly one of many players racing for it", async () => {
    for (let i = 0; i < 4; i++) await joinAs(i);
    const racers = await Promise.all(Array.from({ length: 20 }, (_, i) => joinAs(10 + i)));
    expect(racers.filter((r) => r?.status === "confirmed")).toHaveLength(1);
    expect(await count("confirmed")).toBe(5);
  });

  it("a player cannot hold two entries, even when clicking twice at once", async () => {
    const twice = await Promise.all([joinAs(1), joinAs(1), joinAs(1)]);
    expect(twice.filter(Boolean)).toHaveLength(1);
    expect((await statuses()).length).toBe(1);
  });
});

describe("rules of the join statement", () => {
  it("full with no waitlist refuses the entry", async () => {
    await tournament({ capacity: 2, waitlist: false });
    await Promise.all([0, 1, 2, 3].map((i) => joinAs(i)));
    expect(await count("confirmed")).toBe(2);
    expect((await statuses()).length).toBe(2);
  });

  it("approval tournaments start entries as pending, and a fee makes them unpaid", async () => {
    await tournament({ capacity: null, approval: true, fee: 50000 });
    expect(await joinAs(1)).toEqual({ status: "pending", waitlistPosition: null });
    expect((await statuses())[0]?.payment_status).toBe("unpaid");
  });

  it("refuses joining or withdrawing once the tournament has started, even if registration was left open", async () => {
    await tournament({ capacity: null, closes: null });
    expect(await joinAs(5)).not.toBeNull();
    await d1.prepare("UPDATE tournaments SET starts_at = ?2 WHERE id = ?1").bind(tid, now - 1).run();
    expect(await joinAs(6)).toBeNull();
    expect((await withdraw(d1, { tournamentId: tid, userId: "u5", now })).withdrawn).toBe(false);
  });

  it("refuses when registration is not open or has closed", async () => {
    await tournament({ capacity: null, status: "published" });
    expect(await joinAs(1)).toBeNull();
    await tournament({ capacity: null, closes: now - 1 });
    expect(await joinAs(1)).toBeNull();
  });

  it("a withdrawn player can join again and goes to the back", async () => {
    await tournament({ capacity: 1 });
    await joinAs(1);
    await joinAs(2);
    await withdraw(d1, { tournamentId: tid, userId: "u1", now });
    expect(await joinAs(1)).toEqual({ status: "waitlisted", waitlistPosition: 1 });
  });
});

describe("withdrawing and the waitlist", () => {
  it("a confirmed player withdrawing promotes the first waitlisted player, in the same transaction", async () => {
    await tournament({ capacity: 2 });
    for (const i of [0, 1, 2, 3]) await joinAs(i);
    const r = await withdraw(d1, { tournamentId: tid, userId: "u0", now });
    expect(r.withdrawn).toBe(true);
    expect(r.promoted).toMatchObject({ userId: "u2", status: "confirmed" });
    expect(await count("confirmed")).toBe(2);
    expect(await count("waitlisted")).toBe(1);
  });

  it("a waitlisted player withdrawing promotes nobody", async () => {
    await tournament({ capacity: 1 });
    for (const i of [0, 1, 2]) await joinAs(i);
    const r = await withdraw(d1, { tournamentId: tid, userId: "u2", now });
    expect(r.promoted).toBeNull();
    expect(await count("confirmed")).toBe(1);
  });

  it("many confirmed players withdrawing at once never overfills the tournament", async () => {
    await tournament({ capacity: 5 });
    for (let i = 0; i < 20; i++) await joinAs(i);
    await Promise.all([0, 1, 2, 3, 4].map((i) => withdraw(d1, { tournamentId: tid, userId: `u${i}`, now })));
    expect(await count("confirmed")).toBe(5);
    const confirmed = (await statuses()).filter((r) => r.status === "confirmed").map((r) => r.user_id).sort();
    expect(confirmed).toEqual(["u5", "u6", "u7", "u8", "u9"]);
  });

  it("with approval on, promotion goes to pending, not confirmed", async () => {
    await tournament({ capacity: 1, approval: true });
    await joinAs(0);
    await d1.prepare("UPDATE registrations SET status = 'confirmed' WHERE user_id = 'u0' AND tournament_id = ?").bind(tid).run();
    await joinAs(1);
    const r = await withdraw(d1, { tournamentId: tid, userId: "u0", now });
    expect(r.promoted).toMatchObject({ userId: "u1", status: "pending" });
  });

  it("cannot withdraw after registration closes", async () => {
    await tournament({ capacity: null });
    await joinAs(0);
    expect((await withdraw(d1, { tournamentId: tid, userId: "u0", now: now + 2 * day })).withdrawn).toBe(false);
  });
});

describe("admin statements", () => {
  it("approving respects capacity", async () => {
    await tournament({ capacity: 1, approval: true });
    await joinAs(0);
    await joinAs(1);
    const ids = (await d1.prepare("SELECT id FROM registrations WHERE tournament_id = ? ORDER BY user_id").bind(tid).all<{ id: string }>()).results.map((r) => r.id);
    expect((await approveStatement(d1, ids[0]!, now).all()).results).toHaveLength(1);
    expect((await approveStatement(d1, ids[1]!, now).all()).results).toHaveLength(0);
  });

  it("moving to the waitlist puts the entry last, and promotion only fills free places", async () => {
    await tournament({ capacity: 1 });
    for (const i of [0, 1, 2]) await joinAs(i);
    const first = (await d1.prepare("SELECT id FROM registrations WHERE tournament_id = ? AND user_id = 'u0'").bind(tid).first<{ id: string }>())!.id;
    await d1.batch([toWaitlistStatement(d1, first, now), promoteStatement(d1, tid, now)]);
    const rows = await statuses();
    expect(rows.find((r) => r.user_id === "u1")?.status).toBe("confirmed");
    expect(rows.find((r) => r.user_id === "u0")).toMatchObject({ status: "waitlisted", waitlist_position: 3 });
    expect((await promoteStatement(d1, tid, now).all()).results).toHaveLength(0);
  });
});

describe("account deletion", () => {
  it("frees the player's places in upcoming tournaments, even after registration closed, and moves the waitlist up", async () => {
    await tournament({ capacity: 1 });
    // Players no other test uses: the D1 is shared across this file.
    await joinAs(37);
    await joinAs(38);
    await d1.prepare("UPDATE tournaments SET registration_closes_at = ?2 WHERE id = ?1").bind(tid, now - 1).run();
    const promoted = await withdrawUpcoming(d1, { userId: "u37", now });
    expect(promoted).toEqual([expect.objectContaining({ userId: "u38", status: "confirmed" })]);
    expect((await statuses()).map((r) => [r.user_id, r.status])).toEqual([["u37", "withdrawn"], ["u38", "confirmed"]]);
  });

  it("keeps entries of tournaments that already started", async () => {
    await tournament({ capacity: null });
    await joinAs(39);
    await d1.prepare("UPDATE tournaments SET starts_at = ?2 WHERE id = ?1").bind(tid, now - 1).run();
    expect(await withdrawUpcoming(d1, { userId: "u39", now })).toEqual([]);
    expect((await statuses())[0]?.status).toBe("confirmed");
  });
});
