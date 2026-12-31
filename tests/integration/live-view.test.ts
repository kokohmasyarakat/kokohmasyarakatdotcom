import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { createDb, type Db } from "@/db";
import { addLivePlayer, createLiveRound, enterLiveResult, loadLiveEvent, publishLiveRound, setLivePlayerDropped, startLiveEvent } from "@/lib/live-events";
import { liveVersion, type LiveView, loadLiveView } from "@/lib/live-view";
import type { RoundStage } from "@/db/schema";
import { freshD1 } from "./d1";

vi.mock("server-only", () => ({}));

let d1: D1Database;
let db: Db;
let close: () => Promise<void>;
const at = { tournamentId: "t", actorUserId: "u39" };
const ids = Array.from({ length: 9 }, (_, i) => `account-id-${9 - i}`); // Later ids sort first.
beforeAll(async () => {
  ({ d1, close } = await freshD1(40));
  db = createDb(d1);
  await d1.batch([
    d1.prepare(`INSERT INTO tournaments (id, name, slug, starts_at, status, points_multiplier, is_online, waitlist_enabled, requires_approval, created_at, updated_at) VALUES ('t', 't', 'cup', 0, 'registration_closed', 100, 0, 1, 0, 0, 0), ('d', 'd', 'draft-cup', 0, 'draft', 100, 0, 1, 0, 0, 0)`),
    d1.prepare("INSERT INTO live_events (tournament_id, best_of, rounds, top_cut, seed, created_at, updated_at) VALUES ('d', 1, 3, 0, 's', 0, 0)"),
    ...ids.flatMap((id, i) => [
      d1.prepare("INSERT INTO users (id, name, email, email_verified, display_name, role, banned, created_at, updated_at) VALUES (?1, ?2, ?3, 1, ?4, 'player', 0, 0, 0)").bind(id, `Real Name ${i}`, `secret${i}@example.com`, `nick${i}`),
      d1.prepare("INSERT INTO registrations (id, tournament_id, user_id, status, payment_status, checked_in_at, created_at, updated_at) VALUES (?1, 't', ?2, 'confirmed', 'not_required', ?3, 0, 0)").bind(crypto.randomUUID(), id, i === 8 ? null : 1),
    ]),
  ]);
  await startLiveEvent(db, { ...at, bestOf: 3, rounds: 2, topCut: 4, thirdPlaceMatch: true, seed: "secret-seed" });
}, 60_000);
afterAll(async () => close?.());

const view = async () => (await loadLiveView(db, "t"))!;
const create = (stage: RoundStage, round: number) => createLiveRound(db, { ...at, stage, round });
const publish = (stage: RoundStage, round: number) => publishLiveRound(db, { ...at, stage, round });
async function finish() {
  for (const m of (await loadLiveEvent(db, "t"))!.matches.filter((x) => x.result === null)) await enterLiveResult(db, { ...at, matchId: m.id, seen: null, result: { kind: "win", winner: "a", games: [2, 1] } });
}
const pairs = (v: LiveView) => v.rounds.map((r) => [r.stage, r.round, r.matches.length]);

describe("the public view of a live event", () => {
  it("shows a round only once it is published", async () => {
    expect(pairs(await view())).toEqual([]);
    await create("swiss", 1);
    expect(pairs(await view())).toEqual([]);
    expect((await view()).standings).toEqual([]);
    await publish("swiss", 1);
    expect(pairs(await view())).toEqual([["swiss", 1, 4]]);
  });
  it("holds display names only: no account id, real name, email or seed", async () => {
    const text = JSON.stringify(await view());
    expect(text).toContain("nick0");
    expect(text).not.toMatch(/account-id|Real Name|secret/);
  });
  it("keeps every player's number when someone joins late, and hides deleted accounts", async () => {
    const before = (await view()).players;
    await finish();
    expect(await addLivePlayer(db, { ...at, userId: ids[8]! })).toEqual({ ok: true }); // Its id sorts before all others.
    const after = await view();
    expect(after.players.slice(0, 8)).toEqual(before);
    expect(after.players[8]).toBe("nick8");
    await d1.prepare("UPDATE users SET deleted_at = 1, display_name = 'former.x' WHERE id = ?1").bind(ids[0]).run();
    expect((await view()).players.filter((p) => p === null)).toHaveLength(1);
    expect(JSON.stringify(await view())).not.toContain("former.x");
  });
  it("shows the bracket and the final places when they are decided, not before", async () => {
    await create("swiss", 2);
    // A draft bye is not in the standings yet.
    expect((await view()).standings.reduce((n, s) => n + s.wins, 0)).toBe(4);
    await publish("swiss", 2);
    await finish();
    const swiss = (await view()).standings;
    await create("top_cut", 1);
    expect((await view()).rounds.some((r) => r.stage === "top_cut")).toBe(false);
    await publish("top_cut", 1);
    await finish();
    await create("top_cut", 2);
    await publish("top_cut", 2);
    let v = await view();
    expect(v.rounds.map((r) => r.left)).toEqual([null, null, 4, 2]);
    expect(v.places).toBeNull();
    const [final, third] = (await loadLiveEvent(db, "t"))!.matches.filter((m) => m.result === null);
    await enterLiveResult(db, { ...at, matchId: final!.id, seen: null, result: { kind: "win", winner: "b", games: [0, 2] } });
    expect((await view()).places).toBeNull(); // The third-place match is still being played.
    await enterLiveResult(db, { ...at, matchId: third!.id, seen: null, result: { kind: "wo", winner: "a" } });
    v = await view();
    // Seeds 1 and 2 reached the final and 2 won; 4 and 3 lost the semi-finals and 4 won third place.
    expect(v.places).toEqual([1, 0, 3, 2].map((i) => swiss[i]!.player));
  });
});

describe("the version check", () => {
  it("changes with every change, and does not answer for drafts or tournaments without a live event", async () => {
    const before = (await liveVersion(db, "cup"))!;
    expect((await view()).version).toBe(before);
    await setLivePlayerDropped(db, { ...at, userId: ids[3]!, dropped: true });
    expect(await liveVersion(db, "cup")).toBe(before + 1);
    expect(await liveVersion(db, "draft-cup")).toBeNull();
    expect(await liveVersion(db, "nope")).toBeNull();
  });
});
