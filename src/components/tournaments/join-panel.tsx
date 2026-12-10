import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle } from "@/components/ui/card";
import type { tournaments } from "@/db/schema";
import { isActive, joinBlocker, joinOutcome, withdrawOpen } from "@/lib/domain/registration-status";
import { formatDateTime, formatIdr, type Locale } from "@/lib/format";
import { myEntry } from "@/lib/queries";
import { getSession } from "@/lib/session";
import { EntryStatusBadge, PaymentBadge } from "./entry-badges";
import { JoinForm, WithdrawButton } from "./join-form";

type T = typeof tournaments.$inferSelect;

/**
 * The registration box on a tournament page: the player's own entry, or the Join button with its
 * confirmation step, or why joining is not possible right now. The server re-checks everything.
 */
export async function JoinPanel({ t, confirmed, locale }: { t: T; confirmed: number; locale: Locale }) {
  const tr = await getTranslations("join");
  const session = await getSession();
  const user = session?.user ?? null;
  const now = new Date();
  const entry = user ? await myEntry(t.id, user.id) : undefined;

  const window = (
    <>
      {t.registrationOpensAt || t.registrationClosesAt ? (
        <ul className="space-y-1">
          {t.registrationOpensAt && <li>{tr("opens", { date: formatDateTime(t.registrationOpensAt, locale) })}</li>}
          {t.registrationClosesAt && <li>{tr("closes", { date: formatDateTime(t.registrationClosesAt, locale) })}</li>}
        </ul>
      ) : null}
      {t.requiresApproval && <p className="text-muted-foreground">{tr("approval")}</p>}
    </>
  );

  if (entry && isActive(entry.status)) {
    return (
      <Card className="space-y-3 text-sm">
        <CardTitle>{tr("yourEntry")}</CardTitle>
        <div className="flex flex-wrap gap-2">
          <EntryStatusBadge status={entry.status} />
          {entry.paymentStatus !== "not_required" && <PaymentBadge status={entry.paymentStatus} />}
        </div>
        <p>{tr(`explain.${entry.status}`, { position: entry.waitlistRank ?? 0 })}</p>
        {entry.paymentStatus === "unpaid" && t.entryFeeAmount ? (
          <p className="rounded-lg bg-muted p-3">
            {tr("payReminder", { amount: formatIdr(t.entryFeeAmount) })}
            {t.entryFeeNotes && <span className="mt-1 block whitespace-pre-line">{t.entryFeeNotes}</span>}
          </p>
        ) : null}
        {window}
        {withdrawOpen(t, now) ? <WithdrawButton tournamentId={t.id} /> : <p className="text-muted-foreground">{tr("withdrawClosed")}</p>}
      </Card>
    );
  }

  const blocker = joinBlocker({ user: user ? { emailVerified: user.emailVerified, banned: user.banned ?? false } : null, tournament: t, confirmed, now });
  const outcome = joinOutcome({ capacity: t.capacity, confirmed, requiresApproval: t.requiresApproval, waitlistEnabled: t.waitlistEnabled });

  return (
    <Card className="space-y-3 text-sm">
      <CardTitle>{tr("title")}</CardTitle>
      {window}
      {entry?.status === "rejected" && <p className="text-danger">{tr("wasRejected")}</p>}
      {entry?.status === "no_show" && <p className="text-muted-foreground">{tr("wasNoShow")}</p>}
      {entry && (entry.status === "rejected" || entry.status === "no_show") ? null : blocker === null ? (
        <JoinForm
          tournamentId={t.id}
          outcome={outcome}
          fee={t.entryFeeAmount ? formatIdr(t.entryFeeAmount) : null}
          feeNotes={t.entryFeeNotes}
          hasRules={Boolean(t.rules)}
        />
      ) : blocker === "login" ? (
        <Link href={`/login?next=${encodeURIComponent(`/tournaments/${t.slug}`)}`} className={buttonVariants({ size: "full" })}>{tr("loginToJoin")}</Link>
      ) : blocker === "full" ? (
        <button type="button" disabled className={buttonVariants({ size: "full" })}>{tr("full")}</button>
      ) : (
        <p className="rounded-lg bg-muted p-3">{tr(`blocked.${blocker}`, { date: t.registrationOpensAt ? formatDateTime(t.registrationOpensAt, locale) : "" })}</p>
      )}
    </Card>
  );
}
