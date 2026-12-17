"use client";

import { Upload } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { publishResults, recalculatePoints, saveResults, type ResultsActionResult } from "@/app/admin/results/actions";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/controls";
import { FormMessage } from "@/components/ui/field";
import { PLACEMENTS, type BonusPoints, type Placement } from "@/db/schema";
import { parseResultsTable, splitDelimited, type ImportError, type ResultRow } from "@/lib/domain/results-input";
import { bonusOfPlacement, matchScore } from "@/lib/leaderboard";
import { readXlsxRows } from "@/lib/xlsx";

type Player = { userId: string; displayName: string; name: string; checkedIn: boolean };
type Num = "wins" | "losses" | "noShowLosses";
type DraftRow = { placement: Placement | ""; wins: string; losses: string; noShowLosses: string };

const toText = (v: number | null | undefined) => (v === null || v === undefined ? "" : String(v));
const NUMS: Num[] = ["wins", "losses", "noShowLosses"];

export function ResultsGrid({
  tournamentId,
  players,
  initial,
  bonusPoints,
  published,
  canEdit,
}: {
  tournamentId: string;
  players: Player[];
  initial: (ResultRow & { pointsAwarded: number | null })[];
  bonusPoints: BonusPoints;
  published: boolean;
  canEdit: boolean;
}) {
  const t = useTranslations("admin.results");
  const tp = useTranslations("placement");
  const router = useRouter();
  const file = useRef<HTMLInputElement>(null);
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [paste, setPaste] = useState("");
  const [confirmPublish, setConfirmPublish] = useState(false);
  const [order, setOrder] = useState(() => players.map((p) => p.userId));
  const [draft, setDraft] = useState<Record<string, DraftRow>>(() =>
    Object.fromEntries(
      players.map((p) => {
        const r = initial.find((x) => x.userId === p.userId);
        return [p.userId, { placement: r?.placement ?? "", wins: toText(r?.wins), losses: toText(r?.losses), noShowLosses: toText(r?.noShowLosses) }];
      }),
    ),
  );
  const nameOf = (id: string) => players.find((p) => p.userId === id)?.displayName ?? "?";

  const parseNum = (s: string) => {
    const v = s.trim();
    if (v === "") return null;
    const n = Number(v);
    return Number.isInteger(n) && n >= 0 ? n : NaN;
  };
  const counts = (d: DraftRow) => d.placement !== "" || NUMS.some((c) => d[c].trim() !== "");
  // Live preview of what saving will store: (match score + placement bonus) x participants.
  const participants = order.filter((id) => counts(draft[id]!)).length;
  const preview = (d: DraftRow) => {
    if (!counts(d)) return null;
    const [wins, losses, noShowLosses] = NUMS.map((c) => parseNum(d[c]));
    if ([wins, losses, noShowLosses].some((n) => Number.isNaN(n))) return null;
    const bonus = d.placement ? bonusOfPlacement(d.placement, bonusPoints) : 0;
    return { bonus, total: (matchScore({ wins: wins!, losses: losses!, noShowLosses: noShowLosses! }) + bonus) * participants };
  };

  const describe = (r: ResultsActionResult) => {
    if (r.ok) return null;
    const e = r.error;
    if (e.kind === "missingPlace" || e.kind === "unknownPlayer") return t(`errors.${e.kind}`, { player: nameOf(e.userId) });
    if (e.kind === "tooMany") return t("errors.tooMany", { placement: tp(e.placement), max: e.max });
    return t(`errors.${e.kind}`);
  };

  const rows = (): ResultRow[] | null => {
    const out: ResultRow[] = [];
    for (const id of order) {
      const d = draft[id]!;
      // A row left completely empty is not part of the results (for example a player who did not play).
      if (!counts(d)) continue;
      const [wins, losses, noShowLosses] = NUMS.map((c) => parseNum(d[c]));
      if ([wins, losses, noShowLosses].some((n) => Number.isNaN(n))) {
        setMsg({ kind: "error", text: t("errors.number", { player: nameOf(id) }) });
        return null;
      }
      out.push({ userId: id, placement: d.placement || null, wins: wins!, losses: losses!, noShowLosses: noShowLosses! });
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

  /** Best placement first, then higher final score, then name. */
  const sortByPlacement = (d: Record<string, DraftRow>) =>
    setOrder((o) =>
      [...o].sort((a, b) => {
        const rank = (id: string) => (d[id]!.placement ? PLACEMENTS.indexOf(d[id]!.placement as Placement) : PLACEMENTS.length);
        const total = (id: string) => preview(d[id]!)?.total ?? -1;
        return rank(a) - rank(b) || total(b) - total(a) || nameOf(a).localeCompare(nameOf(b));
      }),
    );

  const applyTable = (table: string[][]) => {
    const { rows: parsed, errors } = parseResultsTable(table, players);
    if (errors.length) return setMsg({ kind: "error", text: errors.slice(0, 5).map((e: ImportError) => t(`paste.${e.kind}`, { line: e.line })).join(" ") });
    const next = { ...draft };
    for (const r of parsed) next[r.userId] = { placement: r.placement ?? "", wins: toText(r.wins), losses: toText(r.losses), noShowLosses: toText(r.noShowLosses) };
    setDraft(next);
    sortByPlacement(next);
    setMsg({ kind: "success", text: t("paste.applied", { count: parsed.length }) });
  };

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    try {
      const isXlsx = /\.xlsx$/i.test(f.name);
      applyTable(isXlsx ? await readXlsxRows(await f.arrayBuffer()) : splitDelimited(await f.text()));
    } catch {
      setMsg({ kind: "error", text: t("upload.unreadable") });
    } finally {
      if (file.current) file.current.value = "";
    }
  };

  const setCell = (userId: string, patch: Partial<DraftRow>) => setDraft((d) => ({ ...d, [userId]: { ...d[userId]!, ...patch } }));

  return (
    <div className="space-y-5">
      {msg && <FormMessage kind={msg.kind}>{msg.text}</FormMessage>}
      {canEdit && (
        <div className="flex flex-wrap items-start gap-3 rounded-lg border border-border p-3">
          <div className="space-y-1">
            <input ref={file} type="file" accept=".csv,.xlsx,.txt,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" className="sr-only" id="results-file" aria-label={t("upload.button")} tabIndex={-1} onChange={(e) => onFile(e.target.files?.[0])} />
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => file.current?.click()}>
              <Upload aria-hidden className="size-4" /> {t("upload.button")}
            </Button>
            <p className="max-w-md text-xs text-muted-foreground">{t("upload.hint")}</p>
          </div>
          <Button type="button" variant="ghost" size="sm" onClick={() => sortByPlacement(draft)}>{t("sort")}</Button>
          <details className="w-full">
            <summary className="cursor-pointer text-sm font-semibold">{t("paste.title")}</summary>
            <div className="mt-3 space-y-2">
              <p className="text-xs text-muted-foreground">{t("paste.hint")}</p>
              <Textarea value={paste} onChange={(e) => setPaste(e.target.value)} rows={5} placeholder={"player,placement,wins,losses,wo\nbudi,champion,5,0,0\nsari,top 4,3,2,0"} className="font-mono text-sm" />
              <Button type="button" variant="outline" size="sm" onClick={() => applyTable(splitDelimited(paste))}>{t("paste.apply")}</Button>
            </div>
          </details>
        </div>
      )}
      <div className="-mx-4 overflow-x-auto sm:mx-0">
        <table className="w-full min-w-[760px] text-left text-sm">
          <thead className="border-b border-border text-xs text-muted-foreground">
            <tr>
              <th className="px-2 py-2 font-medium">{t("col.player")}</th>
              <th className="px-2 py-2 font-medium">{t("col.placement")}</th>
              {NUMS.map((c) => <th key={c} className="px-2 py-2 font-medium">{t(`col.${c}`)}</th>)}
              <th className="px-2 py-2 text-right font-medium">{t("col.bonus")}</th>
              <th className="px-2 py-2 text-right font-medium">{t("col.finalScore")}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {order.map((id) => {
              const p = players.find((x) => x.userId === id)!;
              const d = draft[id]!;
              const live = preview(d);
              const saved = initial.find((r) => r.userId === id)?.pointsAwarded;
              return (
                <tr key={id}>
                  <td className="px-2 py-2">
                    <span className="font-semibold">{p.displayName}</span>
                    {!p.checkedIn && <span className="ml-2 text-xs text-muted-foreground">{t("notCheckedIn")}</span>}
                  </td>
                  <td className="px-2 py-2">
                    <select
                      aria-label={`${t("col.placement")} ${p.displayName}`}
                      disabled={!canEdit || pending}
                      value={d.placement}
                      onChange={(e) => setCell(id, { placement: e.target.value as Placement | "" })}
                      className="h-9 rounded-md border border-border bg-surface px-2 text-sm disabled:bg-muted"
                    >
                      <option value="">{t("choosePlacement")}</option>
                      {PLACEMENTS.map((pl) => <option key={pl} value={pl}>{tp(pl)}</option>)}
                    </select>
                  </td>
                  {NUMS.map((c) => (
                    <td key={c} className="px-2 py-2">
                      <input
                        aria-label={`${t(`col.${c}`)} ${p.displayName}`}
                        inputMode="numeric"
                        disabled={!canEdit || pending}
                        value={d[c]}
                        onChange={(e) => setCell(id, { [c]: e.target.value })}
                        className="h-9 w-16 rounded-md border border-border bg-surface px-2 text-sm tabular-nums disabled:bg-muted"
                      />
                    </td>
                  ))}
                  <td className="px-2 py-2 text-right tabular-nums text-muted-foreground">{live ? live.bonus : "–"}</td>
                  <td className="px-2 py-2 text-right font-semibold tabular-nums">
                    {live ? live.total : "–"}
                    {published && saved != null && live && saved !== live.total && <span className="block text-xs font-normal text-muted-foreground">{t("savedScore", { points: saved })}</span>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{t("formula", { participants })}</p>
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
          {published && <Button type="button" variant="ghost" className="whitespace-normal text-left" disabled={pending} onClick={recalc}>{t("recalculate")}</Button>}
        </div>
      )}
    </div>
  );
}
