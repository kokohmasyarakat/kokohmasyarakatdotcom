import { ArrowDown, ArrowUp } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Avatar, PlayerLink } from "@/components/players/player-link";
import { EmptyState } from "@/components/ui/card";
import type { LeaderboardRow } from "@/lib/standings";
import { cn } from "@/lib/utils";

/** Gold, silver and bronze for ranks 1 to 3 (shared with the homepage results). */
export const MEDAL: Record<number, string> = {
  1: "bg-amber-400 text-amber-950",
  2: "bg-slate-300 text-slate-900",
  3: "bg-orange-300 text-orange-950",
};

function Change({ value, labels }: { value: number | null; labels: { up: string; down: string; new: string } }) {
  if (value === null) return <span className="text-xs font-semibold text-sky-700">{labels.new}</span>;
  if (value === 0) return <span aria-hidden className="text-muted-foreground">–</span>;
  const up = value > 0;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums", up ? "text-green-700" : "text-red-700")} title={up ? labels.up : labels.down}>
      {up ? <ArrowUp aria-hidden className="size-3.5" /> : <ArrowDown aria-hidden className="size-3.5" />}
      <span className="sr-only">{up ? labels.up : labels.down}</span>
      {Math.abs(value)}
    </span>
  );
}

/** Series leaderboard (BRIEF 5.5): rank, player, events, wins (1st places), best finish, points, rank change. */
export async function LeaderboardTable({ rows, limit, compact, highlight }: { rows: LeaderboardRow[]; limit?: number; compact?: boolean; highlight?: string }) {
  const t = await getTranslations("leaderboard");
  const tp = await getTranslations("placement");
  if (rows.length === 0) return <EmptyState>{t("empty")}</EmptyState>;
  const shown = limit ? rows.slice(0, limit) : rows;
  const labels = { up: t("up"), down: t("down"), new: t("new") };
  return (
    <div className="relative -mx-5 overflow-x-auto sm:-mx-6">
      <table className="w-full text-left text-sm">
        <thead className="border-b border-border text-xs text-muted-foreground">
          <tr>
            <th scope="col" className="px-5 py-2 sm:px-6">{t("rank")}</th>
            <th scope="col" className="px-2 py-2">{t("player")}</th>
            {!compact && <th scope="col" className="px-2 py-2 text-right">{t("events")}</th>}
            {!compact && <th scope="col" className="px-2 py-2 text-right">{t("wins")}</th>}
            {!compact && <th scope="col" className="px-2 py-2 text-right">{t("best")}</th>}
            <th scope="col" className="px-2 py-2 text-right">{t("points")}</th>
            <th scope="col" className="px-5 py-2 text-right sm:px-6"><span className="sr-only">{t("change")}</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {shown.map((r) => (
            <tr key={r.userId} className={cn(highlight === r.userId && "bg-brand/5", r.rank <= 3 && "text-base sm:text-lg")}>
              <td className="px-5 py-2 font-bold tabular-nums sm:px-6">
                {MEDAL[r.rank] ? (
                  <span className={cn("inline-flex size-8 items-center justify-center rounded-full shadow-sm", MEDAL[r.rank])}>{r.rank}</span>
                ) : (
                  <span className="inline-flex w-8 justify-center">{r.rank}</span>
                )}
              </td>
              <td className="px-2 py-2">
                <span className="flex items-center gap-2">
                  <Avatar image={r.deleted ? null : r.image} name={r.displayName} />
                  <span className={cn(r.rank <= 3 && "font-bold")}><PlayerLink displayName={r.displayName} deleted={r.deleted} /></span>
                </span>
              </td>
              {!compact && <td className="px-2 py-2 text-right tabular-nums">{r.eventsPlayed}</td>}
              {!compact && <td className="px-2 py-2 text-right tabular-nums">{r.firstPlaces}</td>}
              {!compact && <td className="whitespace-nowrap px-2 py-2 text-right">{tp(r.bestFinish)}</td>}
              <td className="px-2 py-2 text-right font-bold tabular-nums">{r.total}</td>
              <td className="px-5 py-2 text-right sm:px-6"><Change value={r.rankChange} labels={labels} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
