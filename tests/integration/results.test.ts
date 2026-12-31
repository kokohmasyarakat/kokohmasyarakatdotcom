// What the admin results screen stores and scores. The league depends on it, so it must not move.
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createDb, type Db } from "@/db";
import { createLiveRound, engineInput, enterLiveResult, loadLiveEvent, lockLiveEvent, publishLiveRound, setLivePlayerDropped, startLiveEvent, unlockLiveEvent } from "@/lib/live-events";
import type { TopCut } from "@/lib/tournament/top-cut";
import { computeStandings } from "@/lib/tournament/swiss";
import { freshD1 } from "./d1";

const h = vi.hoisted(() => ({ db: null as unknown, sent: [] as string[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: () => {} }));
vi.mock("@/lib/session", () => ({ requireAdmin: async () => ({ user: { id: "u39" } }) }));
vi.mock("@/lib/queries", () => ({ getDb: async () => h.db }));
vi.mock("@/lib/env", () => ({ getEnv: async () => ({ AUTH_URL: "https://example.com" }) }));
vi.mock("@/lib/email/send", () => ({ sendEmail: async (_: unknown, m: { to: string }) => void h.sent.push(m.to) }));
const { publishResults, recalculatePoints, saveResults } = await import("@/app/admin/results/actions");

let d1: D1Database;
let db: Db;
let close: () => Promise<void>;
beforeAll(async () => {
  ({ d1, close } = await freshD1(40));
  h.db = db = createDb(d1);
}, 60_000);
afterAll(async () => close?.());
beforeEach(() => void (h.sent.length = 0));

async function tournament(id: string, players: number, status = "in_progress") {
  await d1.prepare(`INSERT INTO tournaments (id, name, slug, starts_at, status, points_multiplier, is_online, waitlist_enabled, requires_approval, created_at, updated_at)
                    VALUES (?1, ?1, ?1, 0, ?2, 100, 0, 1, 0, 0, 0)`).bind(id, status).run();
  await d1.batch(Array.from({ length: players }, (_, i) =>
    d1.prepare("INSERT INTO registrations (id, tournament_id, user_id, status, payment_status, created_at, updated_at) VALUES (?1, ?2, ?3, 'confirmed', 'not_required', 0, 0)").bind(crypto.randomUUID(), id, `u${i}`)));
}
const row = (i: number, placement: string | null, wins: number | null, losses: number | null, noShowLosses: number | null = null) => ({ userId: `u${i}`, placement, wins, losses, noShowLosses });
const stored = async (id: string) =>
  (await d1.prepare("SELECT user_id, place, placement, wins, losses, no_show_losses, points_awarded FROM results WHERE tournament_id = ?1 ORDER BY place, user_id").bind(id).raw()) as unknown[][];
const state = (id: string) => d1.prepare("SELECT status, results_published_at IS NOT NULL published FROM tournaments WHERE id = ?1").bind(id).first();
const audits = async (id: string) => (await d1.prepare("SELECT action FROM audit_log WHERE entity_id = ?1 ORDER BY rowid").bind(id).all<{ action: string }>()).results.map((r) => r.action);
const four = [row(0, "champion", 3, 0), row(1, "runnerUp", 2, 1), row(2, "top4", 1, 1, 1), row(3, "none", 0, 3)];

describe("the admin results screen", () => {
  it("keeps a draft without points, then publishes the points once", async () => {
    await tournament("a", 5);
    expect(await saveResults("a", four)).toEqual({ ok: true });
    expect(await stored("a")).toEqual([
      ["u0", 1, "champion", 3, 0, null, null], ["u1", 2, "runnerUp", 2, 1, null, null], ["u2", 3, "top4", 1, 1, 1, null], ["u3", 4, "none", 0, 3, null, null],
    ]);
    expect(await state("a")).toEqual({ status: "in_progress", published: 0 });

    const outcomes = await Promise.all([publishResults("a"), publishResults("a")]);
    expect(outcomes.filter((o) => o.ok)).toEqual([{ ok: true, emailed: 4 }]);
    expect(h.sent).toHaveLength(4);
    // (5 x W + 2 x L + 1 x WO + bonus) x 4 participants.
    expect((await stored("a")).map((r) => r[6])).toEqual([(15 + 150) * 4, (12 + 80) * 4, (8 + 40) * 4, 6 * 4]);
    expect(await state("a")).toEqual({ status: "completed", published: 1 });
  });
  it("recomputes everyone when a published result changes, and on request", async () => {
    expect(await saveResults("a", [four[0], four[1], row(4, "none", 1, 2)])).toEqual({ ok: true });
    const points = [["u0", (15 + 150) * 3], ["u1", (12 + 80) * 3], ["u4", 9 * 3]];
    expect((await stored("a")).map((r) => [r[0], r[6]])).toEqual(points);
    await d1.prepare("UPDATE results SET points_awarded = 1 WHERE tournament_id = 'a'").run();
    expect(await recalculatePoints("a")).toEqual({ ok: true });
    expect((await stored("a")).map((r) => [r[0], r[6]])).toEqual(points);
    expect(await audits("a")).toEqual(["result.draft_saved", "result.published", "result.updated", "result.recalculated"]);
  });
  it("refuses wrong players, missing or too many placements, and a wrong status", async () => {
    await tournament("b", 4);
    const error = async (rows: unknown) => { const r = await saveResults("b", rows); return r.ok ? null : r.error; };
    expect(await error([])).toEqual({ kind: "empty" });
    expect(await error([row(9, "champion", 1, 0)])).toEqual({ kind: "unknownPlayer", userId: "u9" });
    expect(await error([row(0, null, 1, 0)])).toEqual({ kind: "missingPlace", userId: "u0" });
    expect(await error([row(0, "champion", 1, 0), row(1, "champion", 1, 0)])).toEqual({ kind: "tooMany", placement: "champion", max: 1 });
    expect(await error([row(0, "champion", -1, 0)])).toEqual({ kind: "invalid" });
    expect(await publishResults("b")).toEqual({ ok: false, error: { kind: "noResults" } });
    expect(await recalculatePoints("b")).toEqual({ ok: false, error: { kind: "status" } });
    await tournament("c", 4, "registration_open");
    expect(await saveResults("c", four)).toEqual({ ok: false, error: { kind: "status" } });
    expect([...(await stored("b")), ...(await stored("c"))]).toEqual([]);
  });
});

describe("a live event that becomes league results", () => {
  const at = (tournamentId: string) => ({ tournamentId, actorUserId: "u38" });
  const err = (error: string) => ({ ok: false, error });
  async function start(id: string, players: number, rounds: number, topCut: TopCut) {
    await tournament(id, players, "registration_closed");
    await d1.prepare("UPDATE registrations SET checked_in_at = 1 WHERE tournament_id = ?1").bind(id).run();
    expect(await startLiveEvent(db, { ...at(id), bestOf: 3, rounds, topCut, thirdPlaceMatch: false, seed: "s" })).toEqual({ ok: true });
  }
  /** The lower player number wins every match. */
  async function play(id: string, stage: "swiss" | "top_cut", round: number) {
    expect(await createLiveRound(db, { ...at(id), stage, round })).toEqual({ ok: true });
    expect(await publishLiveRound(db, { ...at(id), stage, round })).toEqual({ ok: true });
    for (const m of (await loadLiveEvent(db, id))!.matches.filter((x) => !x.result)) {
      const a = Number(m.playerA.slice(1)) < Number(m.playerB!.slice(1));
      expect(await enterLiveResult(db, { ...at(id), matchId: m.id, seen: null, result: { kind: "win", winner: a ? "a" : "b", games: a ? [2, 0] : [0, 2] } })).toEqual({ ok: true });
    }
  }
  /** Runs something right before the nth batch, where another person's click could land. */
  const before = (nth: number, run: () => Promise<unknown>): Db => {
    let n = 0;
    return new Proxy(db, { get: (d, k) => (k === "batch" ? async (q: never) => { if (++n === nth) await run(); return d.batch(q); } : Reflect.get(d, k)) });
  };
  const stage = async (id: string) => (await loadLiveEvent(db, id))!.event.stage;

  it("30 players, 5 rounds, Top 8, one drop: the December event, from pairings to published points", async () => {
    await start("dec", 30, 5, 8);
    for (const r of [1, 2, 3]) await play("dec", "swiss", r);
    const e = engineInput((await loadLiveEvent(db, "dec"))!);
    const dropped = computeStandings({ ...e, matches: e.swiss }).filter((r) => r.wins === 1).at(-1)!.playerId;
    await setLivePlayerDropped(db, { ...at("dec"), userId: dropped, dropped: true });
    for (const r of [4, 5]) await play("dec", "swiss", r);
    expect(await lockLiveEvent(db, at("dec"))).toEqual(err("unfinished")); // The top cut is still to come.
    for (const r of [1, 2, 3]) await play("dec", "top_cut", r);
    expect(await lockLiveEvent(db, at("dec"))).toEqual({ ok: true });

    let rows = await stored("dec");
    expect(rows).toHaveLength(30);
    expect(rows.every((r) => r[6] === null)).toBe(true); // A draft: no points, not published.
    expect(await state("dec")).toEqual({ status: "in_progress", published: 0 });
    const count = (p: string) => rows.filter((r) => r[2] === p).length;
    expect(["champion", "runnerUp", "top4", "top8", "top16", "none"].map(count)).toEqual([1, 1, 2, 4, 0, 22]);
    expect([3, 4, 5].map((c) => rows.reduce((t, r) => t + Number(r[c] ?? 0), 0))).toEqual([75, 73, 0]);

    expect(await publishResults("dec")).toEqual({ ok: true, emailed: 30 });
    rows = await stored("dec");
    expect(rows[0]).toEqual(["u0", 1, "champion", 5, 0, null, 5250]);
    expect(rows.find((r) => r[0] === dropped)).toEqual([dropped, 9, "none", 1, 2, null, 270]);
    // Published: the event stays locked.
    expect(await unlockLiveEvent(db, at("dec"))).toEqual(err("published"));
    expect(await stored("dec")).toEqual(rows);
  }, 60_000);

  it("replaces a draft typed in before, and unlocking removes it until the next lock", async () => {
    await start("lock", 5, 2, 0);
    await play("lock", "swiss", 1);
    expect(await lockLiveEvent(db, at("lock"))).toEqual(err("unfinished"));
    await play("lock", "swiss", 2);
    await saveResults("lock", [row(4, "champion", 9, 9)]);
    const outcomes = await Promise.all([lockLiveEvent(db, at("lock")), lockLiveEvent(db, at("lock"))]);
    expect(outcomes.filter((o) => o.ok)).toHaveLength(1);
    const first = await stored("lock");
    expect(first.map((r) => r[2])).toEqual(["champion", "runnerUp", "top4", "top4", "top8"]);
    expect(first.some((r) => r[3] === 9)).toBe(false);

    expect(await unlockLiveEvent(db, at("lock"))).toEqual({ ok: true });
    expect([await stage("lock"), await stored("lock")]).toEqual(["swiss", []]);
    expect(await unlockLiveEvent(db, at("lock"))).toEqual(err("stage"));
    const m = (await loadLiveEvent(db, "lock"))!.matches.find((x) => x.round === 2 && x.playerB)!;
    expect(await enterLiveResult(db, { ...at("lock"), matchId: m.id, seen: m.result, result: { kind: "double_wo" } })).toEqual({ ok: true });
    expect(await lockLiveEvent(db, at("lock"))).toEqual({ ok: true });
    expect((await stored("lock")).filter((r) => r[5] === 1).map((r) => r[0]).sort()).toEqual([m.playerA, m.playerB].sort());
  });

  it("never leaves published results without points when an admin publishes at the same moment", async () => {
    // Unlocked while the admin's publish is between reading the draft and claiming it.
    await start("race", 4, 1, 0);
    await play("race", "swiss", 1);
    await lockLiveEvent(db, at("race"));
    h.db = before(1, () => unlockLiveEvent(db, at("race")));
    expect(await publishResults("race")).toEqual({ ok: false, error: { kind: "status" } });
    h.db = db;
    expect([await state("race"), h.sent]).toEqual([{ status: "in_progress", published: 0 }, []]);

    // Unlocked and locked again in that moment: the new draft has no points yet, so it is not published either.
    await lockLiveEvent(db, at("race"));
    h.db = before(1, async () => { await unlockLiveEvent(db, at("race")); await lockLiveEvent(db, at("race")); });
    expect(await publishResults("race")).toEqual({ ok: false, error: { kind: "status" } });
    h.db = db;

    // Published while the TO's unlock, or lock, is on its way.
    expect(await unlockLiveEvent(before(3, () => publishResults("race")), at("race"))).toEqual(err("published"));
    const points = (await stored("race")).map((r) => r[6]);
    expect(points).toHaveLength(4);
    expect(points).not.toContain(null);

    await start("race2", 4, 1, 0);
    await play("race2", "swiss", 1);
    await saveResults("race2", four);
    expect(await lockLiveEvent(before(3, () => publishResults("race2")), at("race2"))).toEqual(err("published"));
    expect((await stored("race2")).map((r) => r[6])).toEqual([660, 368, 192, 24]);
    expect(await stage("race2")).toBe("swiss");
  });
});
