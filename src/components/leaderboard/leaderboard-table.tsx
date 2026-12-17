import { ArrowDown, ArrowUp } from "lucide-react";
import { getTranslations } from "next-intl/server";
import { Avatar, PlayerLink } from "@/components/players/player-link";
import { EmptyState } from "@/components/ui/card";
import type { LeaderboardRow } from "@/lib/standings";
import { cn } from "@/lib/utils";

/** Gold, silver and bronze for ranks 1 to 3 (shared with the homepage results). */
export const MEDAL: Record<number, string> = {
  1: "metal-1",
  2: "metal-2",
  3: "metal-3",
};
/** Row glow behind the top 3, in the same metal colour. */
const ROW_GLOW: Record<number, string> = {
  1: "bg-[linear-gradient(90deg,rgb(255_210_80/0.22),transparent_70%)] shadow-[inset_3px_0_0_#f5c542]",
  2: "bg-[linear-gradient(90deg,rgb(220_228_240/0.16),transparent_70%)] shadow-[inset_3px_0_0_#d7dde6]",
  3: "bg-[linear-gradient(90deg,rgb(231_160_101/0.18),transparent_70%)] shadow-[inset_3px_0_0_#e7a065]",
};

function Change({ value, labels }: { value: number | null; labels: { up: string; down: string; new: string } }) {
  if (value === null) return <span className="rounded-sm bg-sky-400/15 px-1.5 py-0.5 font-cond text-xs font-bold uppercase text-sky-300">{labels.new}</span>;
  if (value === 0) return <span aria-hidden className="text-muted-foreground">–</span>;
  const up = value > 0;
  return (
    <span className={cn("inline-flex items-center gap-0.5 text-xs font-semibold tabular-nums", up ? "text-green-400" : "text-red-400")} title={up ? labels.up : labels.down}>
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
        <thead className="border-b border-border font-cond text-xs uppercase tracking-wider text-muted-foreground">
          <tr>
            <th scope="col" className="py-2 pl-3 pr-1 sm:px-6">{t("rank")}</th>
            <th scope="col" className="px-2 py-2">{t("player")}</th>
            {!compact && <th scope="col" className="hidden px-2 py-2 text-right min-[360px]:table-cell">{t("events")}</th>}
            {!compact && <th scope="col" className="hidden px-2 py-2 text-right sm:table-cell">{t("wins")}</th>}
            {/* Wins and best finish are hidden on phones, where they pushed the points off screen; the player page shows both. */}
            {!compact && <th scope="col" className="hidden px-2 py-2 text-right sm:table-cell">{t("best")}</th>}
            <th scope="col" className="px-2 py-2 text-right">{t("points")}</th>
            <th scope="col" className="py-2 pl-1 pr-3 text-right sm:px-6"><span className="sr-only">{t("change")}</span></th>
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {shown.map((r) => (
            <tr key={r.userId} className={cn("transition-colors hover:bg-white/[0.03]", ROW_GLOW[r.rank], highlight === r.userId && "bg-brand/15", r.rank <= 3 && "text-base sm:text-lg")}>
              <td className="py-2.5 pl-3 pr-1 font-cond text-lg font-bold tabular-nums sm:px-6">
                {MEDAL[r.rank] ? (
                  <span className={cn("inline-flex size-8 -skew-x-12 items-center justify-center rounded-sm shadow-[0_0_18px_-4px_currentColor]", MEDAL[r.rank])}>{r.rank}</span>
                ) : (
                  <span className="inline-flex w-8 justify-center">{r.rank}</span>
                )}
              </td>
              <td className="px-2 py-2">
                <span className="flex items-center gap-2">
                  {/* Below 400px the avatar goes and names shorten (and below 360px the events column), so the points still fit. */}
                  <span className="hidden min-[400px]:contents"><Avatar image={r.deleted ? null : r.image} name={r.displayName} /></span>
                  <span className={cn("block max-w-24 truncate min-[400px]:max-w-32 sm:max-w-none", r.rank <= 3 && "font-bold")}><PlayerLink displayName={r.displayName} deleted={r.deleted} /></span>
                </span>
              </td>
              {!compact && <td className="hidden px-2 py-2 text-right tabular-nums min-[360px]:table-cell">{r.eventsPlayed}</td>}
              {!compact && <td className="hidden px-2 py-2 text-right tabular-nums sm:table-cell">{r.firstPlaces}</td>}
              {!compact && <td className="hidden whitespace-nowrap px-2 py-2 text-right sm:table-cell">{tp(r.bestFinish)}</td>}
              <td className="px-2 py-2 text-right font-cond text-lg font-bold tabular-nums">{r.total.toLocaleString("en-US")}</td>
              <td className="py-2 pl-1 pr-3 text-right sm:px-6"><Change value={r.rankChange} labels={labels} /></td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
