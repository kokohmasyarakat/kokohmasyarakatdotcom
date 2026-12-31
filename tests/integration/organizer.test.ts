import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, type Db } from "@/db";
import { addEntry } from "@/lib/add-entry";
import { canBeAdded, confirmedEntrants, displayNames, findAccounts, isOrganizer, organizersOf, setCheckedIn, setOrganizer, tournamentsToRun } from "@/lib/organizer";
import { freshD1 } from "./d1";

vi.mock("server-only", () => ({}));

let d1: D1Database;
let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ d1, close } = await freshD1(120));
  db = createDb(d1);
  const t = (id: string, status: string) =>
    d1.prepare(`INSERT INTO tournaments (id, name, slug, starts_at, status, points_multiplier, is_online, waitlist_enabled, requires_approval, created_at, updated_at) VALUES (?1, ?1, ?1, 0, ?2, 100, 0, 1, 0, 0, 0)`).bind(id, status);
  await d1.batch([
    t("mine", "registration_closed"), t("other", "registration_closed"), t("done", "completed"),
    d1.prepare("UPDATE users SET banned = 1 WHERE id = 'u5'"),
    d1.prepare("UPDATE users SET deleted_at = 1, banned = 1 WHERE id = 'u6'"),
    d1.prepare("UPDATE users SET display_name = 'budi_x' WHERE id = 'u7'"),
    d1.prepare("UPDATE users SET display_name = 'budiyx' WHERE id = 'u8'"),
  ]);
}, 60_000);
afterAll(async () => close?.());

const set = (userId: string, on: boolean, tournamentId = "mine") => setOrganizer(db, { tournamentId, userId, actorUserId: "u0", on });
const env = { EMAIL_PROVIDER: "log", APP_ENV: "test", AUTH_URL: "http://localhost", get DB() { return d1; } } as never;

describe("who may run an event", () => {
  it("is a TO for the named tournament only, until removed or banned", async () => {
    expect(await isOrganizer(db, "mine", "u1")).toBe(false);
    expect(await set("u1", true)).toBe(true);
    expect(await set("u1", true)).toBe(true); // Twice is harmless.
    expect(await set("u1", true, "done")).toBe(true);
    expect(await isOrganizer(db, "mine", "u1")).toBe(true);
    expect(await isOrganizer(db, "other", "u1")).toBe(false);
    expect((await organizersOf(db, "mine")).map((o) => o.id)).toEqual(["u1"]);
    expect((await tournamentsToRun(db, "u1")).map((t) => t.id)).toEqual(["mine"]); // Not the completed one.
    await d1.prepare("UPDATE users SET banned = 1 WHERE id = 'u1'").run();
    expect(await isOrganizer(db, "mine", "u1")).toBe(false);
    await d1.prepare("UPDATE users SET banned = 0 WHERE id = 'u1'").run();
    expect(await set("u1", false)).toBe(true);
    expect(await isOrganizer(db, "mine", "u1")).toBe(false);
  });
  it("cannot be a banned, deleted or unknown account, or for an unknown tournament", async () => {
    for (const u of ["u5", "u6", "nobody"]) expect(await set(u, true)).toBe(false);
    expect(await set("u2", true, "nope")).toBe(false);
  });
});

describe("the door", () => {
  it("finds accounts by display name, never by email, and returns nothing else", async () => {
    expect(await findAccounts(db, "mine", "example.com")).toEqual([]);
    expect(await findAccounts(db, "mine", "%%")).toEqual([]);
    expect(await findAccounts(db, "mine", "budi_x")).toEqual([{ id: "u7", displayName: "budi_x" }]);
    expect((await findAccounts(db, "mine", "u5")).map((u) => u.id)).not.toContain("u5"); // Banned.
    expect(await canBeAdded(db, "u5")).toBe(false);
    expect(await canBeAdded(db, "u7")).toBe(true);
  });
  it("adds players as confirmed and present, and lists them without private data", async () => {
    const add = (input: unknown) => addEntry(env, db, "u0", "mine", input, { checkedIn: true });
    expect(await add({ mode: "existing", userId: "u7" })).toMatchObject({ ok: true, userId: "u7" });
    expect(await add({ mode: "existing", userId: "u7" })).toEqual({ ok: false, error: "already" });
    expect(await add({ mode: "walkin", name: "Tamu Satu", displayName: "tamu1" })).toMatchObject({ ok: true });
    expect(await add({ mode: "walkin", name: "Tamu Dua", displayName: "TAMU1" })).toEqual({ ok: false, error: "displayNameTaken" });
    expect(await findAccounts(db, "mine", "budi_x")).toEqual([]); // Already entered.
    const list = await confirmedEntrants(db, "mine");
    expect(list.map((e) => [e.displayName, e.checkedIn])).toEqual([["budi_x", 1], ["tamu1", 1]]);
    expect(Object.keys(list[0]!).sort()).toEqual(["checkedIn", "displayName", "id"]);
  });
  it("still adds players from the admin page as not checked in", async () => {
    await addEntry(env, db, "u0", "other", { mode: "existing", userId: "u9" });
    expect((await confirmedEntrants(db, "other"))[0]).toMatchObject({ id: "u9", checkedIn: 0 });
  });
  it("checks in only players with a confirmed entry in this tournament", async () => {
    const check = (userId: string, checkedIn: boolean) => setCheckedIn(db, { tournamentId: "mine", userId, actorUserId: "u0", checkedIn });
    expect(await check("u7", false)).toBe(true);
    expect((await confirmedEntrants(db, "mine"))[0]!.checkedIn).toBe(0);
    expect(await check("u9", true)).toBe(false); // Entered in the other tournament.
  });
  it("looks up more names than D1 binds in one statement", async () => {
    expect(await displayNames(db, Array.from({ length: 120 }, (_, i) => `u${i}`))).toHaveLength(120);
  });
});
