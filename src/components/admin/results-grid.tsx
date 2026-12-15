"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { publishResults, recalculatePoints, saveResults, type ResultsActionResult } from "@/app/admin/results/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/controls";
import { FormMessage } from "@/components/ui/field";
import { parseResultsPaste, type ResultRow } from "@/lib/domain/results-input";

type Player = { userId: string; displayName: string; name: string; checkedIn: boolean };
type Cell = "place" | "wins" | "losses" | "noShowLosses" | "score";
type Draft = Record<string, Record<Cell, string>>;

const toText = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));

export function ResultsGrid({
  tournamentId,
  players,
  initial,
  published,
  canEdit,
}: {
  tournamentId: string;
  players: Player[];
  initial: (ResultRow & { pointsAwarded: number | null })[];
  published: boolean;
  canEdit: boolean;
}) {
  const t = useTranslations("admin.results");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [paste, setPaste] = useState("");
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [draft, setDraft] = useState<Draft>(() =>
    Object.fromEntries(
      players.map((p) => {
        const r = initial.find((x) => x.userId === p.userId);
        return [p.userId, { place: toText(r?.place), wins: toText(r?.wins), losses: toText(r?.losses), noShowLosses: toText(r?.noShowLosses), score: toText(r?.score) }];
      }),
    ),
  );
  const nameOf = (id: string) => players.find((p) => p.userId === id)?.displayName ?? "?";

  const describe = (r: ResultsActionResult) => {
    if (r.ok) return null;
    const e = r.error;
    if (e.kind === "missingPlace" || e.kind === "unknownPlayer") return t(`errors.${e.kind}`, { player: nameOf(e.userId) });
    if (e.kind === "places") return t("errors.places", { expected: e.expected, got: e.got });
    return t(`errors.${e.kind}`);
  };

  const rows = (): ResultRow[] | null => {
    const out: ResultRow[] = [];
    for (const p of players) {
      const d = draft[p.userId]!;
      const num = (s: string, decimal = false) => {
        const v = s.trim().replace(",", ".");
        if (v === "") return null;
        const n = Number(v);
        return Number.isFinite(n) && n >= 0 && (decimal || Number.isInteger(n)) ? n : NaN;
      };
      const r = { userId: p.userId, place: num(d.place), wins: num(d.wins), losses: num(d.losses), noShowLosses: num(d.noShowLosses), score: num(d.score, true) };
      if (Object.values(r).some((v) => typeof v === "number" && Number.isNaN(v))) {
        setMsg({ kind: "error", text: t("errors.number", { player: p.displayName }) });
        return null;
      }
      // A row left completely empty is not part of the results (for example a player who did not play).
      if (r.place === null && r.wins === null && r.losses === null && r.noShowLosses === null && r.score === null) continue;
      out.push(r);
    }
    return out;
  };

  const save = () =>
    start(async () => {
      setMsg(null);
      const r = rows();
      if (!r) return;
      const res = await saveResults(tournamentId, r);
      if (!res.ok) return setMsg({ kind: "error", text: describe(res)! });
      setMsg({ kind: "success", text: published ? t("savedPublished") : t("savedDraft") });
      router.refresh();
    });

  const publish = () =>
    start(async () => {
      setMsg(null);
      const r = rows();
      if (!r) return;
      const saved = await saveResults(tournamentId, r);
      if (!saved.ok) return setMsg({ kind: "error", text: describe(saved)! });
      const res = await publishResults(tournamentId);
      setConfirmPublish(false);
      if (!res.ok) return setMsg({ kind: "error", text: describe(res)! });
      setMsg({ kind: "success", text: t("publishedNow", { count: res.emailed ?? 0 }) });
      router.refresh();
    });

  const recalc = () =>
    start(async () => {
      const res = await recalculatePoints(tournamentId);
      setMsg(res.ok ? { kind: "success", text: t("recalculated") } : { kind: "error", text: describe(res)! });
      router.refresh();
    });

  const applyPaste = () => {
    const { rows: parsed, errors } = parseResultsPaste(paste, players);
    if (errors.length) return setMsg({ kind: "error", text: errors.map((e) => t(`paste.${e.kind}`, { line: e.line })).join(" ") });
    setDraft((d) => {
      const next = { ...d };
      for (const r of parsed) next[r.userId] = { place: toText(r.place), wins: toText(r.wins), losses: toText(r.losses), noShowLosses: toText(r.noShowLosses), score: toText(r.score) };
      return next;
    });
    setMsg({ kind: "success", text: t("paste.applied", { count: parsed.length }) });
  };

  const cell = (userId: string, c: Cell) => (
    <input
      aria-label={`${t(`col.${c}`)} ${nameOf(userId)}`}
      inputMode={c === "score" ? "decimal" : "numeric"}
      disabled={!canEdit || pending}
      value={draft[userId]![c]}
      onChange={(e) => setDraft((d) => ({ ...d, [userId]: { ...d[userId]!, [c]: e.target.value } }))}
      className="h-9 w-16 rounded-md border border-border bg-surface px-2 text-sm tabular-nums disabled:bg-muted"
    />
  );

  return (
    <div className="space-y-5">
      {msg && <FormMessage kind={msg.kind}>{msg.text}</FormMessage>}
      {canEdit && (
        <details className="rounded-lg border border-border p-3">
          <summary className="cursor-pointer text-sm font-semibold">{t("paste.title")}</summary>
          <div className="mt-3 space-y-2">
            <p className="text-xs text-muted-foreground">{t("paste.hint")}</p>
            <Textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={5} placeholder={"display_name,place,wins,losses,wo,score\nbudi,1,4,1,0,"} className="font-mono text-sm" />
            <Button type="button" variant="outline" size="sm" onClick={applyPaste}>{t("paste.apply")}</Button>
          </div>
        </details>
      )}
      <div className="-mx-4 overflow-x-auto sm:mx-0">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="border-b border-border text-xs text-muted-foreground">
            <tr>
              <th className="px-2 py-2 font-medium">{t("col.player")}</th>
              {(["place", "wins", "losses", "noShowLosses", "score"] as const).map((c) => <th key={c} className="px-2 py-2 font-medium">{t(`col.${c}`)}</th>)}
              {published && <th className="px-2 py-2 font-medium">{t("col.points")}</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {players.map((p) => (
              <tr key={p.userId}>
                <td className="px-2 py-2">
                  <span className="font-semibold">{p.displayName}</span>
                  {!p.checkedIn && <span className="ml-2 text-xs text-muted-foreground">{t("notCheckedIn")}</span>}
                </td>
                {(["place", "wins", "losses", "noShowLosses", "score"] as const).map((c) => <td key={c} className="px-2 py-2">{cell(p.userId, c)}</td>)}
                {published && <td className="px-2 py-2 tabular-nums">{toText(initial.find((r) => r.userId === p.userId)?.pointsAwarded)}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{t("emptyRowHint")}</p>
      {canEdit && (
        <div className="flex flex-wrap items-start gap-2">
          <Button type="button" variant="outline" disabled={pending} onClick={save}>{published ? t("saveAndRecompute") : t("saveDraft")}</Button>
          {!published &&
            (confirmPublish ? (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted p-2 text-sm">
                <span>{t("publishConfirm")}</span>
                <Button type="button" size="sm" disabled={pending} onClick={publish}>{t("publishYes")}</Button>
                <Button type="button" size="sm" variant="ghost" onClick={() => setConfirmPublish(false)}>{t("cancel")}</Button>
              </div>
            ) : (
              <Button type="button" disabled={pending} onClick={() => setConfirmPublish(true)}>{t("publish")}</Button>
            ))}
          {published && <Button type="button" variant="ghost" disabled={pending} onClick={recalc}>{t("recalculate")}</Button>}
        </div>
      )}
    </div>
  );
}
