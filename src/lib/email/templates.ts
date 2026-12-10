import type { Locale } from "@/lib/format";
import type { EmailMessage } from "./send";

const escape = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

function layout(title: string, paragraphs: string[], button: { label: string; url: string }) {
  const body = paragraphs.map((p) => `<p style="margin:0 0 16px;line-height:1.5">${escape(p)}</p>`).join("");
  return `<!doctype html><html><body style="margin:0;background:#f5f5f4;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;color:#1c1917">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:32px 16px">
<table role="presentation" width="100%" style="max-width:520px;background:#fff;border-radius:12px;padding:32px">
<tr><td><p style="margin:0 0 24px;font-weight:700;font-size:18px">Kokoh Masyarakat</p>
<h1 style="margin:0 0 16px;font-size:22px">${escape(title)}</h1>${body}
<p style="margin:24px 0"><a href="${escape(button.url)}" style="background:#b91c1c;color:#fff;text-decoration:none;padding:12px 20px;border-radius:8px;display:inline-block;font-weight:600">${escape(button.label)}</a></p>
<p style="margin:0;color:#78716c;font-size:13px;word-break:break-all">${escape(button.url)}</p>
</td></tr></table></td></tr></table></body></html>`;
}

const copy = {
  verify: {
    id: {
      subject: "Konfirmasi email kamu",
      title: "Konfirmasi email kamu",
      lines: ["Klik tombol di bawah untuk mengonfirmasi email kamu. Setelah itu kamu bisa mendaftar turnamen."],
      button: "Konfirmasi email",
    },
    en: {
      subject: "Confirm your email",
      title: "Confirm your email",
      lines: ["Click the button below to confirm your email. After that you can sign up for tournaments."],
      button: "Confirm email",
    },
  },
  reset: {
    id: {
      subject: "Atur ulang kata sandi",
      title: "Atur ulang kata sandi",
      lines: ["Kami menerima permintaan untuk mengatur ulang kata sandi kamu. Tautan ini berlaku 1 jam.", "Kalau kamu tidak memintanya, abaikan email ini."],
      button: "Atur ulang kata sandi",
    },
    en: {
      subject: "Reset your password",
      title: "Reset your password",
      lines: ["We received a request to reset your password. This link is valid for 1 hour.", "If you did not ask for this, ignore this email."],
      button: "Reset password",
    },
  },
} as const;

function build(kind: keyof typeof copy, locale: Locale, to: string, url: string): EmailMessage {
  const c = copy[kind][locale];
  return {
    to,
    subject: c.subject,
    html: layout(c.title, [...c.lines], { label: c.button, url }),
    text: `${c.title}\n\n${c.lines.join("\n\n")}\n\n${url}\n`,
  };
}

export const verifyEmailMessage = (locale: Locale, to: string, url: string) => build("verify", locale, to, url);
export const resetPasswordMessage = (locale: Locale, to: string, url: string) => build("reset", locale, to, url);

/**
 * Sent to every entrant when the organizer cancels a tournament. We do not store each player's
 * language, so organizer-triggered emails carry Bahasa Indonesia first and English below.
 */
export function tournamentCancelledMessage(to: string, t: { name: string; when: { id: string; en: string }; url: string }): EmailMessage {
  const id = [`Turnamen ${t.name} (${t.when.id}) dibatalkan oleh penyelenggara.`, "Kalau kamu sudah membayar biaya pendaftaran, penyelenggara akan menghubungi kamu soal pengembalian dana."];
  const en = [`The organizer has cancelled ${t.name} (${t.when.en}).`, "If you paid an entry fee, the organizer will contact you about a refund."];
  const title = `Turnamen dibatalkan / Tournament cancelled: ${t.name}`;
  return {
    to,
    subject: title,
    html: layout(title, [...id, "---", ...en], { label: "Lihat turnamen / View tournament", url: t.url }),
    text: `${title}\n\n${id.join("\n\n")}\n\n---\n\n${en.join("\n\n")}\n\n${t.url}\n`,
  };
}
