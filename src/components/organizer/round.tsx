"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState, type ReactNode } from "react";
import type { OrganizerInput } from "@/app/organizer/actions";
import { useOp } from "@/components/organizer/use-op";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/controls";
import { FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { resultKey, resultOptions } from "@/lib/tournament/result-options";
import type { BestOf, MatchResult } from "@/lib/tournament/swiss";
import { cn } from "@/lib/utils";

/** A button for one change, with its error under it. */
export function OpButton({ tournamentId, input, confirm, variant, size, children }: { tournamentId: string; input: OrganizerInput; confirm?: string; variant?: "primary" | "outline" | "ghost"; size?: "sm" | "full"; children: ReactNode }) {
  const t = useTranslations("organizer.errors");
  const { pending, error, run } = useOp(tournamentId);
  return (
    <div className={size === "full" ? "w-full space-y-2" : "space-y-2"}>
      <Button type="button" variant={variant} size={size} disabled={pending} onClick={() => (!confirm || window.confirm(confirm)) && run(input)}>{children}</Button>
      {error && <FormMessage kind="error">{t(error)}</FormMessage>}
    </div>
  );
}

type Named = { id: string; name: string };

/** The pairings of a draft. Tap one player, then another, to swap them. */
export function DraftPairings({ tournamentId, round, matches }: { tournamentId: string; round: number; matches: { id: string; table: number | null; a: Named; b: Named | null }[] }) {
  const t = useTranslations("organizer");
  const { pending, error, run } = useOp(tournamentId);
  const [picked, setPicked] = useState<Named | null>(null);
  const tap = (p: Named) => {
    if (!picked) return setPicked(p);
    setPicked(null);
    if (picked.id !== p.id) run({ op: "swap", round, playerX: picked.id, playerY: p.id });
  };
  const player = (p: Named) => (
    <button
      type="button"
      disabled={pending}
      aria-pressed={picked?.id === p.id}
      onClick={() => tap(p)}
      className={cn("min-h-11 min-w-0 break-words rounded-md border px-3 py-2 text-left text-sm font-semibold disabled:opacity-50", picked?.id === p.id ? "border-brand bg-brand/20" : "border-border hover:bg-muted")}
    >
      {p.name}
    </button>
  );
  return (
    <div className="space-y-3">
      <p role="status" className="text-sm text-muted-foreground">{picked ? t("swap.second", { name: picked.name }) : t("swap.first")}</p>
      {error && <FormMessage kind="error">{t(`errors.${error}`)}</FormMessage>}
      <ol className="space-y-2">
        {matches.map((m) => (
          <li key={m.id} className="grid grid-cols-[2rem_minmax(0,1fr)_minmax(0,1fr)] items-center gap-2">
            <span className="text-center font-cond font-bold text-muted-foreground">{m.table ?? "-"}</span>
            {player(m.a)}
            {m.b ? player(m.b) : <span className="px-3 text-sm text-muted-foreground">{t("round.byeShort")}</span>}
          </li>
        ))}
      </ol>
    </div>
  );
}

/** The result of one match, saved as soon as it is chosen. */
export function ResultSelect({ tournamentId, matchId, a, b, result, bestOf, topCut, canClear, disabled }: {
  tournamentId: string; matchId: string; a: string; b: string; result: MatchResult | null; bestOf: BestOf; topCut: boolean; canClear: boolean; disabled: boolean;
}) {
  const t = useTranslations("organizer");
  const { pending, error, run } = useOp(tournamentId);
  const saved = resultKey(result);
  // The choice shows until the page has the saved result, unless that result changes meanwhile.
  const [choice, setChoice] = useState<{ key: string; over: string } | null>(null);
  const options = resultOptions(bestOf, topCut);
  const text = (r: (typeof options)[number]) => {
    if (r.kind === "double_loss" || r.kind === "double_wo") return t(`result.${r.kind}`);
    const [winner, loser] = r.winner === "a" ? [a, b] : [b, a];
    return r.kind === "wo" ? t("result.wo", { winner, loser }) : t("result.win", { winner, score: [...r.games].sort((x, y) => y - x).join("-") });
  };
  return (
    <div className="space-y-2">
      <Select
        aria-label={t("result.label", { a, b })}
        value={choice?.over === saved ? choice.key : saved}
        disabled={disabled || pending}
        onChange={(e) => {
          const key = e.target.value;
          setChoice({ key, over: saved });
          run({ op: "result", matchId, seen: result as Exclude<MatchResult, { kind: "bye" | "missed" }> | null, result: options.find((r) => resultKey(r) === key) ?? null }, { failed: () => setChoice(null) });
        }}
        className={cn(saved ? "border-success/50" : "border-dashed")}
      >
        <option value="" disabled={!canClear}>{t("result.none")}</option>
        {options.map((r) => <option key={resultKey(r)} value={resultKey(r)}>{text(r)}</option>)}
      </Select>
      {error && <FormMessage kind="error">{t(`errors.${error}`)}</FormMessage>}
    </div>
  );
}

/** Starts, shows and stops the clock of a round. It only alerts; the TO still enters every result. */
export function RoundTimer({ tournamentId, stage, round, endsAt, minutes }: { tournamentId: string; stage: "swiss" | "top_cut"; round: number; endsAt: number | null; minutes: number }) {
  const t = useTranslations("organizer.timer");
  const te = useTranslations("organizer.errors");
  const { pending, error, run } = useOp(tournamentId);
  const [value, setValue] = useState(String(minutes));
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    if (endsAt === null) return;
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const timer = setInterval(tick, 1000);
    return () => (clearTimeout(first), clearInterval(timer));
  }, [endsAt]);

  const left = endsAt === null || now === null ? null : Math.max(0, Math.ceil((endsAt - now) / 1000));
  return (
    <div className="space-y-2 rounded-lg border border-border p-3">
      {endsAt === null ? (
        <form
          className="flex flex-wrap items-center gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run({ op: "timer", stage, round, minutes: Number(value) });
          }}
        >
          <label className="flex items-center gap-2 text-sm font-medium">
            <Input type="number" inputMode="numeric" min={1} max={180} required value={value} onChange={(e) => setValue(e.target.value)} className="w-20" />
            {t("minutes")}
          </label>
          <Button type="submit" variant="outline" disabled={pending}>{t("start")}</Button>
        </form>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          {left === 0 ? (
            <p role="alert" className="font-display text-3xl text-danger">{t("over")}</p>
          ) : (
            <p role="timer" aria-label={t("left")} className="font-display text-3xl tabular-nums">{left === null ? "--:--" : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, "0")}`}</p>
          )}
          <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => run({ op: "timer", stage, round, minutes: null })}>{t("stop")}</Button>
        </div>
      )}
      {error && <FormMessage kind="error">{te(error)}</FormMessage>}
    </div>
  );
}
