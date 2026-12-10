// The Worker entry point. OpenNext builds the Next.js app into .open-next/worker.js; this file
// adds the queue consumer (email delivery) and the cron handler to the same Worker.
// @ts-ignore `.open-next/worker.js` only exists after `opennextjs-cloudflare build`
import { default as nextHandler } from "./.open-next/worker.js";
import { deliverEmail, type EmailMessage } from "./src/lib/email/send";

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

  async scheduled(controller: ScheduledController, _env: Env, _ctx: ExecutionContext) {
    // Phase 4: send the 24 hour tournament reminders (BRIEF 5.3).
    console.log(`[cron] ${controller.cron} at ${new Date(controller.scheduledTime).toISOString()}: nothing to do yet`);
  },
} satisfies ExportedHandler<Env, EmailMessage>;
