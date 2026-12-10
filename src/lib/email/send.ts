import { createDb } from "@/db";
import { devEmailOutbox } from "@/db/schema";

export type EmailMessage = { to: string; subject: string; html: string; text: string };

type EmailEnv = Pick<
  CloudflareEnv,
  "EMAIL_PROVIDER" | "EMAIL_FROM" | "EMAIL_QUEUE" | "DB" | "APP_ENV"
> & { RESEND_API_KEY?: string };

/**
 * The only way the app sends email. In preview and production the message goes on the
 * EMAIL_QUEUE and the queue consumer in custom-worker.ts delivers it, so a slow provider never
 * slows a page. With EMAIL_PROVIDER=log (development and tests) it is delivered at once.
 */
export async function sendEmail(env: EmailEnv, message: EmailMessage) {
  if (env.EMAIL_PROVIDER === "log" || !env.EMAIL_QUEUE) {
    await deliverEmail(env, message);
    return;
  }
  await env.EMAIL_QUEUE.send(message);
}

/** Actually delivers one email. Called by the queue consumer, or directly in log mode. Throws on failure so the queue retries. */
export async function deliverEmail(env: EmailEnv, message: EmailMessage) {
  switch (env.EMAIL_PROVIDER) {
    case "log": {
      if (env.APP_ENV === "production") throw new Error("EMAIL_PROVIDER=log is not allowed in production");
      console.log(`[email] to=${message.to} subject=${message.subject}\n${message.text}`);
      await createDb(env.DB).insert(devEmailOutbox).values(message);
      return;
    }
    case "resend": {
      if (!env.RESEND_API_KEY) throw new Error("RESEND_API_KEY is not set");
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          to: [message.to],
          subject: message.subject,
          html: message.html,
          text: message.text,
        }),
      });
      if (!res.ok) throw new Error(`Resend responded ${res.status}: ${await res.text()}`);
      return;
    }
    default:
      throw new Error(`Unknown EMAIL_PROVIDER: ${String(env.EMAIL_PROVIDER)}`);
  }
}
