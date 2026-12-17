"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { changeTournamentStatus, duplicateTournament } from "@/app/admin/tournaments/actions";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { Select } from "@/components/ui/controls";
import { Input } from "@/components/ui/input";
import type { TournamentStatus } from "@/lib/domain/tournament-status";

/** Status buttons for the allowed next statuses, cancel with typed confirmation, and duplicate. */
export function TournamentControls({ id, next }: { id: string; next: TournamentStatus[] }) {
  const t = useTranslations("admin.tournaments");
  const ts = useTranslations("tournament.status");
  const te = useTranslations("admin.errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [confirm, setConfirm] = useState("");
  const [showCancel, setShowCancel] = useState(false);
  const [choice, setChoice] = useState("");

  const run = (to: TournamentStatus) =>
    start(async () => {
      setMessage(null);
      const r = await changeTournamentStatus(id, to, confirm);
      if (!r.ok) return setMessage({ kind: "error", text: r.error === "transition" ? te("transition") : r.error === "confirm" ? t("cancelConfirm") : te("generic") });
      setShowCancel(false);
      setConfirm("");
      setChoice("");
      setMessage({ kind: "success", text: r.emailed !== undefined ? t("cancelledEmails", { count: r.emailed }) : t("statusNow", { status: ts(to) }) });
      router.refresh();
    });

  const moves = next.filter((s) => s !== "cancelled");
  return (
    <div className="space-y-4">
      {message && <FormMessage kind={message.kind}>{message.text}</FormMessage>}
      {moves.length > 0 && (
        <div className="flex flex-wrap items-end gap-2">
          <label className="grid gap-1 text-sm">
            <span className="font-medium">{t("statusChange")}</span>
            <Select value={choice} disabled={pending} onChange={(e) => setChoice(e.target.value)} className="min-h-9 w-56 text-sm">
              <option value="">{t("statusChoose")}</option>
              {moves.map((s) => <option key={s} value={s}>{ts(s)}</option>)}
            </Select>
          </label>
          {/* One explicit, confirmed step, so a stray click cannot move the status or send emails. */}
          <Button
            type="button"
            size="sm"
            disabled={pending || !choice}
            onClick={() => window.confirm(t("statusConfirm", { status: ts(choice as TournamentStatus) })) && run(choice as TournamentStatus)}
          >
            {t("statusApply")}
          </Button>
        </div>
      )}
      {next.includes("cancelled") &&
        (showCancel ? (
          <div className="space-y-2 rounded-lg border border-danger/30 bg-danger/5 p-3">
            <label htmlFor="cancel-confirm" className="block text-sm">{t("cancelConfirm")}</label>
            <Input id="cancel-confirm" value={confirm} onChange={(e) => setConfirm(e.target.value)} autoCapitalize="characters" className="max-w-48" />
            <Button type="button" variant="danger" size="sm" disabled={pending} onClick={() => run("cancelled")}>{t("cancel")}</Button>
          </div>
        ) : (
          <Button type="button" variant="ghost" size="sm" className="text-danger" onClick={() => setShowCancel(true)}>{t("cancel")}</Button>
        ))}
      <div className="border-t border-border pt-4">
        <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => start(() => duplicateTournament(id))}>{t("duplicate")}</Button>
        <p className="mt-1 text-xs text-muted-foreground">{t("duplicateHint")}</p>
      </div>
    </div>
  );
}
