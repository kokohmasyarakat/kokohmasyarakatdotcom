// The Worker entry point. OpenNext builds the Next.js app into .open-next/worker.js; this file
// adds the queue consumer (email delivery) and the cron handler to the same Worker.
// @ts-ignore `.open-next/worker.js` only exists after `opennextjs-cloudflare build`
import { default as nextHandler } from "./.open-next/worker.js";
import { deliverEmail, type EmailMessage } from "./src/lib/email/send";
import { cleanupAnalytics } from "./src/lib/analytics/store";
import { sendDueReminders } from "./src/lib/reminders";

type Env = CloudflareEnv & { RESEND_API_KEY?: string };

export default {
  fetch: nextHandler.fetch,

  async queue(batch: MessageBatch<EmailMessage>, env: Env) {
    for (const message of batch.messages) {
      try {
        await deliverEmail(env, message.body);
        message.ack();
      } catch (error) {
        console.error("[email] delivery failed, will retry", error);
        message.retry({ delaySeconds: Math.min(60 * 2 ** message.attempts, 3600) });
      }
    }
  },

  async scheduled(controller: ScheduledController, env: Env, ctx: ExecutionContext) {
    // The 24 hour tournament reminders (BRIEF 5.3); see src/lib/reminders.ts.
    ctx.waitUntil(
      sendDueReminders(env, controller.scheduledTime).then((r) =>
        console.log(`[cron] ${controller.cron}: reminders for ${r.tournaments} tournament(s), ${r.emails} email(s)`),
      ),
    );
    // Analytics retention (13 months). Once a day is enough: the first run after 00:00 UTC.
    if (new Date(controller.scheduledTime).getUTCHours() === 0 && new Date(controller.scheduledTime).getUTCMinutes() < 15) {
      ctx.waitUntil(cleanupAnalytics(env.DB, controller.scheduledTime).then((n) => console.log(`[cron] analytics retention removed ${n} row(s)`)));
    }
  },
} satisfies ExportedHandler<Env, EmailMessage>;
