// The Worker entry point. OpenNext builds the Next.js app into .open-next/worker.js; this file
// adds the queue consumer (email delivery) and the cron handler to the same Worker.
// @ts-ignore `.open-next/worker.js` only exists after `opennextjs-cloudflare build`
import { default as nextHandler } from "./.open-next/worker.js";
import { deliverEmail, type EmailMessage } from "./src/lib/email/send";
import { cleanupAnalytics } from "./src/lib/analytics/store";
import { sendDueReminders } from "./src/lib/reminders";
import { langFromUrl, withLocaleCookie } from "./src/lib/lang-param";
import { safeDecode } from "./src/lib/utils";

type Env = CloudflareEnv & { RESEND_API_KEY?: string };

export default {
  async fetch(request: Request, env: Env, ctx: ExecutionContext) {
    const url = new URL(request.url);
    // A broken %-escape (/players/abc%2) makes the Next.js server throw a 500 before any page runs.
    if (safeDecode(url.pathname) === null) return new Response("Bad request", { status: 400 });
    const lang = langFromUrl(url);
    if (!lang) return nextHandler.fetch(request, env, ctx);
    // `?lang=` URLs (hreflang): render in that language and remember it for the next pages.
    const res = await nextHandler.fetch(withLocaleCookie(request, lang), env, ctx);
    const out = new Response(res.body, res);
    out.headers.append("set-cookie", `locale=${lang}; Path=/; Max-Age=31536000; SameSite=Lax; Secure`);
    return out;
  },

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
