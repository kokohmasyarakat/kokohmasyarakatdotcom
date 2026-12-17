// The registration statements that must be safe when many players act at once. D1 has no
// interactive transactions, but it runs one statement at a time per database, so every decision
// about capacity happens inside a single SQL statement, and multi-step changes go in one batch
// (a batch is a transaction). Plain D1 is used here (not Drizzle) so the SQL is explicit and the
// integration test can run it against a real local D1. Times are Unix milliseconds.

const CONFIRMED_COUNT = `(SELECT COUNT(*) FROM registrations r WHERE r.tournament_id = t.id AND r.status = 'confirmed')`;
const IS_FULL = `(t.capacity IS NOT NULL AND ${CONFIRMED_COUNT} >= t.capacity)`;
const NEXT_WAITLIST_POSITION = (tournament: string) =>
  `(SELECT COALESCE(MAX(w.waitlist_position), 0) + 1 FROM registrations w WHERE w.tournament_id = ${tournament} AND w.status = 'waitlisted')`;

export type JoinResult = { status: "confirmed" | "pending" | "waitlisted"; waitlistPosition: number | null };

/**
 * Joins a tournament in one statement: confirmed when a place is free (pending if the tournament
 * needs approval), waitlisted when full and the waitlist is on, nothing when it is full without a
 * waitlist, not open, outside the registration window, after the start time (an admin can still add
 * a walk-in), or the player already has an active entry.
 * A withdrawn player joining again reuses their row. Returns null when nothing was written.
 */
export function joinStatement(d1: D1Database, a: { id: string; tournamentId: string; userId: string; note: string | null; now: number }) {
  return d1
    .prepare(
      `INSERT INTO registrations (id, tournament_id, user_id, status, waitlist_position, payment_status, player_note, created_at, updated_at)
       SELECT ?1, t.id, ?2,
         CASE WHEN ${IS_FULL} THEN 'waitlisted' WHEN t.requires_approval THEN 'pending' ELSE 'confirmed' END,
         CASE WHEN ${IS_FULL} THEN ${NEXT_WAITLIST_POSITION("t.id")} END,
         CASE WHEN COALESCE(t.entry_fee_amount, 0) > 0 THEN 'unpaid' ELSE 'not_required' END,
         ?3, ?4, ?4
       FROM tournaments t
       WHERE t.id = ?5
         AND t.status = 'registration_open'
         AND t.starts_at > ?4
         AND (t.registration_opens_at IS NULL OR t.registration_opens_at <= ?4)
         AND (t.registration_closes_at IS NULL OR t.registration_closes_at > ?4)
         AND NOT (${IS_FULL} AND t.waitlist_enabled = 0)
       ON CONFLICT (tournament_id, user_id) DO UPDATE SET
         status = excluded.status, waitlist_position = excluded.waitlist_position,
         payment_status = CASE WHEN registrations.payment_status = 'paid' THEN 'paid' ELSE excluded.payment_status END,
         player_note = excluded.player_note, checked_in_at = NULL, created_at = excluded.created_at, updated_at = excluded.updated_at
       WHERE registrations.status = 'withdrawn'
       RETURNING status, waitlist_position`,
    )
    .bind(a.id, a.userId, a.note, a.now, a.tournamentId);
}

export async function join(d1: D1Database, a: Parameters<typeof joinStatement>[1]): Promise<JoinResult | null> {
  const row = await joinStatement(d1, a).first<{ status: JoinResult["status"]; waitlist_position: number | null }>();
  return row ? { status: row.status, waitlistPosition: row.waitlist_position } : null;
}

/**
 * Moves the first waitlisted player up when a confirmed place is free: to confirmed, or to pending
 * when the tournament needs approval. Capacity is checked inside the statement, so running it when
 * nothing was freed does nothing. Returns the promoted entry, if any.
 */
export function promoteStatement(d1: D1Database, tournamentId: string, now: number) {
  return d1
    .prepare(
      `UPDATE registrations
       SET status = CASE WHEN (SELECT requires_approval FROM tournaments WHERE id = ?1) THEN 'pending' ELSE 'confirmed' END,
           waitlist_position = NULL, updated_at = ?2
       WHERE id = (SELECT id FROM registrations WHERE tournament_id = ?1 AND status = 'waitlisted' ORDER BY waitlist_position, created_at LIMIT 1)
         AND EXISTS (SELECT 1 FROM tournaments t WHERE t.id = ?1 AND (t.capacity IS NULL OR ${CONFIRMED_COUNT} < t.capacity))
       RETURNING id, user_id, status`,
    )
    .bind(tournamentId, now);
}

export type Promoted = { id: string; userId: string; status: "confirmed" | "pending" } | null;
const promoted = (rows: { id: string; user_id: string; status: "confirmed" | "pending" }[] | undefined): Promoted =>
  rows?.[0] ? { id: rows[0].id, userId: rows[0].user_id, status: rows[0].status } : null;

/** A player withdraws while registration is open; the waitlist moves up in the same transaction. */
export async function withdraw(d1: D1Database, a: { tournamentId: string; userId: string; now: number }) {
  const [w, p] = await d1.batch<{ id: string; user_id: string; status: "confirmed" | "pending" }>([
    d1
      .prepare(
        `UPDATE registrations SET status = 'withdrawn', waitlist_position = NULL, checked_in_at = NULL, updated_at = ?3
         WHERE tournament_id = ?1 AND user_id = ?2 AND status IN ('pending', 'confirmed', 'waitlisted')
           AND EXISTS (SELECT 1 FROM tournaments t WHERE t.id = ?1 AND t.status = 'registration_open' AND t.starts_at > ?3
                       AND (t.registration_closes_at IS NULL OR t.registration_closes_at > ?3))
         RETURNING id`,
      )
      .bind(a.tournamentId, a.userId, a.now),
    promoteStatement(d1, a.tournamentId, a.now),
  ]);
  return { withdrawn: (w?.results.length ?? 0) > 0, entryId: w?.results[0]?.id ?? null, promoted: promoted(p?.results) };
}

/**
 * A deleted account gives up its places in tournaments that have not started yet, whatever the
 * registration window, and each of those waitlists moves up. Past entries stay for the results.
 */
export async function withdrawUpcoming(d1: D1Database, a: { userId: string; now: number }) {
  const { results: rows } = await d1
    .prepare(
      `UPDATE registrations SET status = 'withdrawn', waitlist_position = NULL, checked_in_at = NULL, updated_at = ?2
       WHERE user_id = ?1 AND status IN ('pending', 'confirmed', 'waitlisted')
         AND tournament_id IN (SELECT id FROM tournaments WHERE starts_at > ?2 AND status NOT IN ('completed', 'cancelled'))
       RETURNING tournament_id`,
    )
    .bind(a.userId, a.now)
    .all<{ tournament_id: string }>();
  const ids = [...new Set(rows.map((r) => r.tournament_id))];
  if (ids.length === 0) return [];
  const promotedRows = await d1.batch<{ id: string; user_id: string; status: "confirmed" | "pending" }>(ids.map((id) => promoteStatement(d1, id, a.now)));
  return promotedRows.map((p) => promoted(p.results)).filter((p): p is NonNullable<Promoted> => p !== null);
}

/** Admin approves a pending or waitlisted entry, only if a place is free. Returns false when full. */
export function approveStatement(d1: D1Database, entryId: string, now: number) {
  return d1
    .prepare(
      `UPDATE registrations SET status = 'confirmed', waitlist_position = NULL, updated_at = ?2
       WHERE id = ?1 AND status IN ('pending', 'waitlisted', 'no_show')
         AND EXISTS (SELECT 1 FROM tournaments t WHERE t.id = registrations.tournament_id
                     AND (t.capacity IS NULL OR ${CONFIRMED_COUNT} < t.capacity
                          OR registrations.status = 'no_show'))
       RETURNING id`,
    )
    .bind(entryId, now);
}

/** Admin moves an entry to the end of the waitlist. */
export function toWaitlistStatement(d1: D1Database, entryId: string, now: number) {
  return d1
    .prepare(
      `UPDATE registrations SET status = 'waitlisted', checked_in_at = NULL, updated_at = ?2,
         waitlist_position = ${NEXT_WAITLIST_POSITION("registrations.tournament_id")}
       WHERE id = ?1 AND status IN ('pending', 'confirmed')
       RETURNING id`,
    )
    .bind(entryId, now);
}

/** Admin sets a simple status (rejected, no_show, pending) when the current status allows it. */
export function setStatusStatement(d1: D1Database, entryId: string, to: "rejected" | "no_show" | "pending", from: readonly string[], now: number) {
  return d1
    .prepare(
      `UPDATE registrations SET status = ?2, waitlist_position = NULL, updated_at = ?3
         ${to === "rejected" ? ", checked_in_at = NULL" : ""}
       WHERE id = ?1 AND status IN (${from.map((s) => `'${s.replace(/'/g, "")}'`).join(", ")})
       RETURNING id`,
    )
    .bind(entryId, to, now);
}

export { promoted as toPromoted };
