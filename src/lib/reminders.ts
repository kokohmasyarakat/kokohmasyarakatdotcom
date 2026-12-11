// The 24 hour reminder (BRIEF 5.3), run by the Cron Trigger in custom-worker.ts. Plain D1 (no
// Next.js request context). Each tournament is claimed with one conditional UPDATE before any
// email goes out, so overlapping cron runs can never send the same reminder twice.
import { reminderMessage } from "@/lib/email/templates";
import { sendEmail, type EmailMessage } from "@/lib/email/send";
import { formatDateTime, formatIdr } from "@/lib/format";

type ReminderEnv = Pick<CloudflareEnv, "DB" | "AUTH_URL" | "EMAIL_PROVIDER" | "EMAIL_FROM" | "EMAIL_QUEUE" | "APP_ENV"> & { RESEND_API_KEY?: string };
type Send = (env: ReminderEnv, message: EmailMessage) => Promise<void>;

const DAY = 24 * 60 * 60 * 1000;

export async function sendDueReminders(env: ReminderEnv, now = Date.now(), send: Send = sendEmail) {
  const claimed = await env.DB.prepare(
    `UPDATE tournaments SET reminder_sent_at = ?1
     WHERE reminder_sent_at IS NULL
       AND status IN ('published', 'registration_open', 'registration_closed')
       AND starts_at > ?1 AND starts_at <= ?2
     RETURNING id, name, slug, starts_at, venue_name, is_online, entry_fee_amount, entry_fee_notes`,
  )
    .bind(now, now + DAY)
    .all<{ id: string; name: string; slug: string; starts_at: number; venue_name: string | null; is_online: number; entry_fee_amount: number | null; entry_fee_notes: string | null }>();

  let sent = 0;
  for (const t of claimed.results) {
    const players = await env.DB.prepare(
      `SELECT u.email, r.payment_status FROM registrations r JOIN users u ON u.id = r.user_id
       WHERE r.tournament_id = ?1 AND r.status = 'confirmed' AND u.deleted_at IS NULL AND u.banned = 0 AND u.email NOT LIKE '%.invalid'`,
    )
      .bind(t.id)
      .all<{ email: string; payment_status: string }>();
    const startsAt = new Date(t.starts_at);
    const ref = {
      name: t.name,
      when: { id: formatDateTime(startsAt, "id"), en: formatDateTime(startsAt, "en") },
      url: `${env.AUTH_URL.replace(/\/$/, "")}/tournaments/${t.slug}`,
      venue: t.is_online ? null : t.venue_name,
    };
    for (const p of players.results) {
      const payment = t.entry_fee_amount && p.payment_status === "unpaid" ? { amount: formatIdr(t.entry_fee_amount), notes: t.entry_fee_notes } : null;
      await send(env, reminderMessage(p.email, ref, payment));
      sent++;
    }
    await env.DB.prepare(
      `INSERT INTO audit_log (id, actor_user_id, action, entity_type, entity_id, before, after, created_at, updated_at)
       VALUES (?1, NULL, 'tournament.reminder_sent', 'tournament', ?2, NULL, ?3, ?4, ?4)`,
    )
      .bind(crypto.randomUUID(), t.id, JSON.stringify({ emails: players.results.length }), now)
      .run();
  }
  return { tournaments: claimed.results.length, emails: sent };
}
