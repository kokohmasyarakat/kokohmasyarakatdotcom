import type { Placement } from "@/db/schema";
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

type Copy = { title: string; lines: string[] };

/**
 * Tournament emails carry Bahasa Indonesia first and English below: a player's language choice is
 * a browser cookie, not stored on the account, and many of these are triggered by the organizer.
 */
function bilingual(to: string, id: Copy, en: Copy, button: { id: string; en: string; url: string }): EmailMessage {
  const title = id.title === en.title ? id.title : `${id.title} / ${en.title}`;
  return {
    to,
    subject: title,
    html: layout(title, [...id.lines, "---", ...en.lines], { label: `${button.id} / ${button.en}`, url: button.url }),
    text: `${title}\n\n${id.lines.join("\n\n")}\n\n---\n\n${en.lines.join("\n\n")}\n\n${button.url}\n`,
  };
}

export type TournamentRef = { name: string; when: { id: string; en: string }; url: string };

/** Sent after a password change or reset. Bilingual: whoever made the change chose the cookie language, maybe not the player. */
export function passwordChangedMessage(to: string, url: string): EmailMessage {
  return bilingual(
    to,
    { title: "Kata sandi kamu diubah", lines: ["Kata sandi akun Kokoh Masyarakat kamu baru saja diubah. Kalau ini kamu, abaikan email ini.", "Kalau bukan kamu, segera atur ulang kata sandi lewat tombol di bawah dan hubungi penyelenggara."] },
    { title: "Your password was changed", lines: ["The password of your Kokoh Masyarakat account was just changed. If this was you, ignore this email.", "If this was not you, reset your password now with the button below and contact the organizer."] },
    { id: "Atur ulang kata sandi", en: "Reset password", url },
  );
}

/** Sent to every entrant when the organizer cancels a tournament. */
export function tournamentCancelledMessage(to: string, t: TournamentRef): EmailMessage {
  return bilingual(
    to,
    { title: `Turnamen dibatalkan: ${t.name}`, lines: [`Turnamen ${t.name} (${t.when.id}) dibatalkan oleh penyelenggara.`, "Kalau kamu sudah membayar biaya pendaftaran, penyelenggara akan menghubungi kamu soal pengembalian dana."] },
    { title: `Tournament cancelled: ${t.name}`, lines: [`The organizer has cancelled ${t.name} (${t.when.en}).`, "If you paid an entry fee, the organizer will contact you about a refund."] },
    { id: "Lihat turnamen", en: "View tournament", url: t.url },
  );
}

export type EntryEmailKind = "confirmed" | "pending" | "waitlisted" | "promoted" | "promotedPending" | "rejected";

/**
 * One email per change to a player's entry (BRIEF 5.3). `payment` is added when an entry fee is
 * still unpaid; `position` is the waitlist place.
 */
export function entryMessage(
  to: string,
  kind: EntryEmailKind,
  t: TournamentRef,
  extra: { position?: number | null; payment?: { amount: string; notes: string | null } | null } = {},
): EmailMessage {
  const pay = extra.payment
    ? {
        id: [`Biaya pendaftaran: ${extra.payment.amount}.${extra.payment.notes ? ` Cara bayar: ${extra.payment.notes}` : ""}`],
        en: [`Entry fee: ${extra.payment.amount}.${extra.payment.notes ? ` How to pay: ${extra.payment.notes}` : ""}`],
      }
    : { id: [], en: [] };
  const pos = extra.position ?? "?";
  const copy: Record<EntryEmailKind, [Copy, Copy]> = {
    confirmed: [
      { title: `Kamu terdaftar: ${t.name}`, lines: [`Tempatmu di ${t.name} (${t.when.id}) sudah dikonfirmasi. Sampai jumpa!`, ...pay.id] },
      { title: `You're in: ${t.name}`, lines: [`Your place in ${t.name} (${t.when.en}) is confirmed. See you there!`, ...pay.en] },
    ],
    pending: [
      { title: `Pendaftaran diterima: ${t.name}`, lines: [`Kami menerima pendaftaranmu untuk ${t.name} (${t.when.id}). Penyelenggara akan meninjaunya dan kamu akan mendapat email saat dikonfirmasi.`, ...pay.id] },
      { title: `Entry received: ${t.name}`, lines: [`We received your entry for ${t.name} (${t.when.en}). The organizer will review it and you will get an email once it is confirmed.`, ...pay.en] },
    ],
    waitlisted: [
      { title: `Daftar tunggu: ${t.name}`, lines: [`${t.name} sudah penuh. Kamu ada di daftar tunggu, urutan ${pos}. Kalau ada tempat kosong, kamu otomatis naik dan mendapat email.`] },
      { title: `Waitlist: ${t.name}`, lines: [`${t.name} is full. You are on the waitlist at position ${pos}. If a place opens up you move up automatically and get an email.`] },
    ],
    promoted: [
      { title: `Ada tempat untukmu: ${t.name}`, lines: [`Seorang pemain mengundurkan diri, jadi kamu naik dari daftar tunggu. Tempatmu di ${t.name} (${t.when.id}) sudah dikonfirmasi.`, ...pay.id, "Kalau kamu tidak bisa datang, mundurlah lewat halaman turnamen supaya pemain berikutnya dapat tempat."] },
      { title: `A place opened up: ${t.name}`, lines: [`A player withdrew, so you moved up from the waitlist. Your place in ${t.name} (${t.when.en}) is confirmed.`, ...pay.en, "If you can no longer come, withdraw on the tournament page so the next player gets the place."] },
    ],
    promotedPending: [
      { title: `Kamu naik dari daftar tunggu: ${t.name}`, lines: [`Ada tempat kosong di ${t.name} (${t.when.id}). Pendaftaranmu sekarang menunggu persetujuan penyelenggara.`] },
      { title: `Off the waitlist: ${t.name}`, lines: [`A place opened up in ${t.name} (${t.when.en}). Your entry is now waiting for the organizer's approval.`] },
    ],
    rejected: [
      { title: `Pendaftaran tidak diterima: ${t.name}`, lines: [`Maaf, penyelenggara tidak dapat menerima pendaftaranmu untuk ${t.name}. Hubungi penyelenggara kalau ada pertanyaan.`] },
      { title: `Entry not accepted: ${t.name}`, lines: [`Sorry, the organizer could not accept your entry for ${t.name}. Contact the organizer if you have questions.`] },
    ],
  };
  const [id, en] = copy[kind];
  return bilingual(to, id, en, { id: "Lihat turnamen", en: "View tournament", url: t.url });
}

/** Sent to every player in the results when they are first published. */
const PLACEMENT_COPY: Record<Placement, { id: string; en: string }> = {
  champion: { id: "Kamu juara 1", en: "You are the champion" },
  runnerUp: { id: "Kamu juara 2", en: "You finished runner-up" },
  top4: { id: "Kamu masuk Top 4", en: "You made the Top 4" },
  top8: { id: "Kamu masuk Top 8", en: "You made the Top 8" },
  top16: { id: "Kamu masuk Top 16", en: "You made the Top 16" },
  none: { id: "Terima kasih sudah bermain", en: "Thanks for playing" },
};

export function resultsPublishedMessage(to: string, t: TournamentRef, r: { placement: Placement; points: number }): EmailMessage {
  const p = PLACEMENT_COPY[r.placement];
  return bilingual(
    to,
    { title: `Hasil: ${t.name}`, lines: [`Hasil ${t.name} sudah diumumkan. ${p.id}, dengan skor akhir ${r.points}.`, "Lihat hasil lengkap dan klasemen seri di situs."] },
    { title: `Results: ${t.name}`, lines: [`The results of ${t.name} are out. ${p.en}, with a final score of ${r.points}.`, "See the full results and the series leaderboard on the site."] },
    { id: "Lihat hasil", en: "View results", url: t.url },
  );
}

/** The 24 hour reminder to confirmed players. */
export function reminderMessage(to: string, t: TournamentRef & { venue: string | null }, payment: { amount: string; notes: string | null } | null): EmailMessage {
  const where = { id: t.venue ? ` di ${t.venue}` : "", en: t.venue ? ` at ${t.venue}` : "" };
  return bilingual(
    to,
    { title: `Besok: ${t.name}`, lines: [`Pengingat: ${t.name} mulai ${t.when.id}${where.id}.`, ...(payment ? [`Biaya pendaftaran ${payment.amount} belum dibayar.${payment.notes ? ` Cara bayar: ${payment.notes}` : ""}`] : []), "Kalau kamu tidak bisa datang, beri tahu penyelenggara."] },
    { title: `Tomorrow: ${t.name}`, lines: [`Reminder: ${t.name} starts ${t.when.en}${where.en}.`, ...(payment ? [`Your entry fee of ${payment.amount} is not paid yet.${payment.notes ? ` How to pay: ${payment.notes}` : ""}`] : []), "If you cannot come, let the organizer know."] },
    { id: "Lihat turnamen", en: "View tournament", url: t.url },
  );
}

/**
 * Sent when an admin links an email to a walk-in player: the link sets a password, which also
 * confirms the email, so the player can log in and see the results they already earned.
 */
export function accountInviteMessage(to: string, p: { displayName: string; url: string }): EmailMessage {
  return bilingual(
    to,
    {
      title: "Aktifkan akun Kokoh Masyarakat kamu",
      lines: [
        `Penyelenggara sudah membuatkan akun untukmu dengan nama tampilan ${p.displayName}. Hasil turnamen yang kamu mainkan sudah tercatat di sana.`,
        "Klik tombol di bawah untuk membuat kata sandi. Tautan ini berlaku 7 hari.",
      ],
    },
    {
      title: "Activate your Kokoh Masyarakat account",
      lines: [
        `The organizer made an account for you with the display name ${p.displayName}. The tournaments you played are already recorded there.`,
        "Click the button below to set a password. This link is valid for 7 days.",
      ],
    },
    { id: "Buat kata sandi", en: "Set password", url: p.url },
  );
}
