// Runs the real registration SQL against a local D1 (Miniflare through wrangler's
// getPlatformProxy), with many players joining at the same moment (BRIEF 5.3 and 11).
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join as pathJoin } from "node:path";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { getPlatformProxy } from "wrangler";
import { approveStatement, join, promoteStatement, toWaitlistStatement, withdraw } from "@/lib/registration";

let d1: D1Database;
let dispose: () => Promise<void>;
let dir: string;
const now = Date.now();
const day = 86_400_000;

beforeAll(async () => {
  dir = mkdtempSync(pathJoin(tmpdir(), "km-race-"));
  const proxy = await getPlatformProxy<{ DB: D1Database }>({ configPath: "wrangler.jsonc", persist: { path: dir } });
  d1 = proxy.env.DB;
  dispose = proxy.dispose;
  for (const file of readdirSync("drizzle/migrations").filter((f) => f.endsWith(".sql")).sort()) {
    const statements = readFileSync(pathJoin("drizzle/migrations", file), "utf8").split("--> statement-breakpoint");
    for (const s of statements) if (s.trim()) await d1.prepare(s).run();
  }
  const users = Array.from({ length: 40 }, (_, i) =>
    d1
      .prepare("INSERT INTO users (id, name, email, email_verified, display_name, role, banned, created_at, updated_at) VALUES (?1, ?1, ?2, 1, ?1, 'player', 0, 0, 0)")
      .bind(`u${i}`, `u${i}@example.com`),
  );
  await d1.batch(users);
}, 60_000);

afterAll(async () => {
  await dispose?.();
  rmSync(dir, { recursive: true, force: true });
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
