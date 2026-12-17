"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { trackConversion } from "@/components/consent/consent-client";
import { joinTournament, withdrawFromTournament } from "@/app/tournaments/actions";
import { Button } from "@/components/ui/button";
import { Checkbox, Textarea } from "@/components/ui/controls";
import { FormMessage } from "@/components/ui/field";
import type { JoinOutcome } from "@/lib/domain/registration-status";

/** Join button, then a confirmation step with the fee, payment notes and the rules checkbox (BRIEF 5.3). */
export function JoinForm({ tournamentId, outcome, fee, feeNotes, hasRules }: { tournamentId: string; outcome: JoinOutcome; fee: string | null; feeNotes: string | null; hasRules: boolean }) {
  const t = useTranslations("join");
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [accept, setAccept] = useState(false);
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  if (!open)
    return (
      <Button type="button" size="full" onClick={() => setOpen(true)}>
        {outcome === "waitlisted" ? t("joinWaitlist") : t("join")}
      </Button>
    );

  const submit = () =>
    start(async () => {
      setError(null);
      const r = await joinTournament({ tournamentId, acceptRules: accept, note: note || undefined });
      if (!r.ok) return setError(t(`errors.${r.error}`));
      trackConversion("tournament_entry", r.eventId);
      router.refresh();
    });

  return (
    <div className="space-y-3 rounded-lg border border-border p-3">
      <p className="font-semibold">{t("confirmTitle")}</p>
      <p>{t(`outcome.${outcome}`)}</p>
      <p>
        {t("fee")}: <strong>{fee ?? t("free")}</strong>
      </p>
      {fee && feeNotes && <p className="whitespace-pre-line rounded-lg bg-muted p-2 text-muted-foreground">{feeNotes}</p>}
      <Checkbox
        checked={accept}
        onChange={(e) => setAccept(e.target.checked)}
        label={t("acceptRules")}
        hint={hasRules ? t("acceptRulesHint") : t("acceptGeneralHint")}
      />
      <label className="block space-y-1">
        <span className="block text-sm font-medium">{t("note")}</span>
        <Textarea value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} rows={2} className="min-h-16" />
        <span className="block text-xs text-muted-foreground">{t("noteHint")}</span>
      </label>
      {error && <FormMessage kind="error">{error}</FormMessage>}
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!accept || pending} onClick={submit}>{t("confirm")}</Button>
        <Button type="button" variant="ghost" disabled={pending} onClick={() => setOpen(false)}>{t("back")}</Button>
      </div>
    </div>
  );
}

export function WithdrawButton({ tournamentId }: { tournamentId: string }) {
  const t = useTranslations("join");
  const router = useRouter();
  const [sure, setSure] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  if (!sure)
    return (
      <Button type="button" variant="outline" size="sm" onClick={() => setSure(true)}>{t("withdraw")}</Button>
    );
  return (
    <div className="space-y-2 rounded-lg border border-danger/30 bg-danger/5 p-3">
      <p>{t("withdrawConfirm")}</p>
      {error && <FormMessage kind="error">{error}</FormMessage>}
      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          variant="danger"
          size="sm"
          disabled={pending}
          onClick={() =>
            start(async () => {
              const r = await withdrawFromTournament(tournamentId);
              if (!r.ok) return setError(t(`errors.${r.error === "closed" ? "withdrawClosed" : r.error}`));
              router.refresh();
            })
          }
        >
          {t("withdrawYes")}
        </Button>
        <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => setSure(false)}>{t("back")}</Button>
      </div>
    </div>
  );
}
