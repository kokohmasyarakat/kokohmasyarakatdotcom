"use client";

import { useLocale, useTranslations } from "next-intl";
import { useState } from "react";
import { Countdown } from "@/components/live/countdown";
import { useLiveRefresh } from "@/components/live/use-live-refresh";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import type { LiveView, LiveViewMatch } from "@/lib/live-view";
import { type Side, sideWins } from "@/lib/tournament/swiss";
import { cn } from "@/lib/utils";

/** The score from one side ("2-1"), or what happened instead. */
function useScore() {
  const t = useTranslations("live");
  return ({ result }: LiveViewMatch, side: Side = "a") => {
    if (!result) return null;
    if (result.kind === "win") return (side === "a" ? result.games : [...result.games].reverse()).join("-");
    return t(result.kind);
  };
}

/** Everything about a running event for the people in the hall. `roundNames` goes with `view.rounds`. */
export function LiveBoard({ slug, view, roundNames, running }: { slug: string; view: LiveView; roundNames: string[]; running: boolean }) {
  const t = useTranslations("live");
  const offline = useLiveRefresh(slug, view.version, running);
  const [tab, setTab] = useState<"pairings" | "standings" | "bracket">("pairings");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<number | null>(null);
  /** Null follows the latest round, also when a new one is published. */
  const [roundIndex, setRoundIndex] = useState<number | null>(null);

  const name = (p: number) => view.players[p] ?? t("former");
  const q = query.trim().toLowerCase();
  const fits = (p: number | null) => p !== null && name(p).toLowerCase().includes(q);
  const current = view.rounds.at(-1);
  const shownIndex = roundIndex !== null && roundIndex < view.rounds.length ? roundIndex : view.rounds.length - 1;
  const shown = view.rounds[shownIndex];
  const bracket = view.rounds.filter((r) => r.stage === "top_cut");
  const tabs = ["pairings", "standings", ...(bracket.length ? (["bracket"] as const) : [])] as const;

  const status = (
    <p role="status" className={cn("text-xs", offline ? "font-semibold text-danger" : "text-muted-foreground")}>{offline ? t("offline") : running ? t("auto") : ""}</p>
  );
  if (!current || !shown) return <div className="space-y-3"><EmptyState>{t("notYet")}</EmptyState>{status}</div>;

  const tables = current.matches.filter((m) => m.b !== null);
  const done = tables.filter((m) => m.result).length;
  const player = (p: number, className?: string) => (
    <button type="button" onClick={() => setPicked(p)} aria-label={t("follow", { name: name(p) })} className={cn("min-h-11 min-w-0 break-words text-left hover:underline", className)}>{name(p)}</button>
  );

  return (
    <div className="space-y-6">
      <Card className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <CardTitle>{current.stage === "swiss" ? t("of", { round: current.round, rounds: view.swissRounds }) : roundNames.at(-1)}</CardTitle>
            <p className="text-sm text-muted-foreground">{t("progress", { done, total: tables.length })}</p>
          </div>
          {running && current.endsAt !== null && done < tables.length && <Countdown key={current.endsAt} endsAt={current.endsAt} label={t("left")} over={t("over")} />}
        </div>
        {status}
      </Card>

      {picked !== null && picked < view.players.length && <PlayerCard view={view} roundNames={roundNames} player={picked} name={name} onClose={() => setPicked(null)} />}

      <div className="space-y-3">
        <div role="group" className={cn("grid gap-1 rounded-lg border border-border p-1", tabs.length === 3 ? "grid-cols-3" : "grid-cols-2")}>
          {tabs.map((x) => (
            <button key={x} type="button" aria-pressed={x === tab} onClick={() => setTab(x)} className={cn("min-h-11 rounded-md px-1 font-cond text-sm font-bold uppercase", x === tab ? "bg-brand text-brand-foreground" : "hover:bg-muted")}>{t(`tabs.${x}`)}</button>
          ))}
        </div>
        {tab !== "bracket" && <Input type="search" autoComplete="off" aria-label={t("search")} placeholder={t("search")} value={query} onChange={(e) => setQuery(e.target.value)} />}
      </div>

      {tab === "pairings" && (
        <Card className="space-y-4">
          {view.rounds.length > 1 && (
            <div role="group" className="flex flex-wrap gap-2">
              {roundNames.map((label, i) => (
                <button key={label} type="button" aria-pressed={i === shownIndex} onClick={() => setRoundIndex(i === view.rounds.length - 1 ? null : i)} className={buttonVariants({ variant: i === shownIndex ? "primary" : "outline", size: "sm" })}>{label}</button>
              ))}
            </div>
          )}
          <MatchList matches={shown.matches.filter((m) => !q || fits(m.a) || fits(m.b))} player={player} thirdPlace={shown.left === 2} />
        </Card>
      )}
      {tab === "standings" && <Standings view={view} rows={view.standings.filter((s) => !q || fits(s.player))} player={player} provisional={done < tables.length && current.stage === "swiss"} />}
      {tab === "bracket" && (
        <>
          {view.places && (
            <Card className="space-y-3">
              <CardTitle>{t("places")}</CardTitle>
              <ol className="space-y-1">{view.places.map((p, i) => <li key={p} className="flex items-center gap-3"><span className="w-6 text-right font-cond text-lg font-bold">{i + 1}</span>{player(p, i === 0 ? "font-bold" : undefined)}</li>)}</ol>
            </Card>
          )}
          {/* The latest round first: that is what people look for. */}
          {view.rounds.map((r, i) => ({ r, label: roundNames[i]! })).filter(({ r }) => r.stage === "top_cut").reverse().map(({ r, label }) => (
            <Card key={label} className="space-y-3">
              <CardTitle>{label}</CardTitle>
              <MatchList matches={r.matches} player={player} thirdPlace={r.left === 2} />
            </Card>
          ))}
        </>
      )}
    </div>
  );
}

function MatchList({ matches, player, thirdPlace }: { matches: LiveViewMatch[]; player: (p: number, className?: string) => React.ReactNode; thirdPlace?: boolean }) {
  const t = useTranslations("live");
  const score = useScore();
  if (matches.length === 0) return <EmptyState>{t("noMatch")}</EmptyState>;
  const side = (m: LiveViewMatch, s: Side, className?: string) => {
    const won = m.result && sideWins(m.result, s);
    return <span className={cn("min-w-0", className)}>{player((s === "a" ? m.a : m.b)!, cn(className, won ? "font-bold" : m.result ? "text-muted-foreground" : "font-semibold"))}{won && <span className="sr-only"> ({t("winner")})</span>}</span>;
  };
  return (
    <ul className="divide-y divide-border">
      {matches.filter((m) => m.b !== null).map((m) => (
        <li key={`${m.a}-${m.b}`} className="py-2">
          <p className="font-cond text-sm font-bold uppercase text-muted-foreground">{thirdPlace && m.table === 2 ? t("third") : t("table", { table: m.table! })}</p>
          <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
            {side(m, "a")}
            <span className={cn("max-w-24 text-center text-sm tabular-nums", m.result ? "font-bold" : "text-muted-foreground")}>{score(m) ?? t("vs")}</span>
            {side(m, "b", "text-right")}
          </div>
        </li>
      ))}
      {matches.filter((m) => m.b === null).map((m) => (
        <li key={m.a} className="flex items-center justify-between gap-3 py-2">{player(m.a)}<span className="text-sm text-muted-foreground">{score(m)}</span></li>
      ))}
    </ul>
  );
}

function Standings({ view, rows, player, provisional }: { view: LiveView; rows: LiveView["standings"]; player: (p: number, className?: string) => React.ReactNode; provisional: boolean }) {
  const t = useTranslations("live");
  const locale = useLocale();
  const pct = (n: number) => n.toLocaleString(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  if (rows.length === 0) return <EmptyState>{t(view.standings.length ? "noMatch" : "notYet")}</EmptyState>;
  return (
    <Card className="space-y-3">
      {provisional && <p className="text-sm">{t("provisional")}</p>}
      <div className="-mx-5 overflow-x-auto sm:-mx-6">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="border-y border-border bg-white/[0.04] font-cond text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pl-5 pr-2 sm:pl-6">#</th>
              <th scope="col" className="px-2 py-2">{t("player")}</th>
              {[t("points"), t("record"), "OMW%", "GW%", "OGW%"].map((h) => <th key={h} scope="col" className="px-2 py-2 text-right last:pr-5 sm:last:pr-6">{h}</th>)}
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.player} className={r.dropped ? "text-muted-foreground" : undefined}>
                <td className="py-1 pl-5 pr-2 sm:pl-6">{r.rank}</td>
                <td className="px-2 py-1">{player(r.player, "font-medium")}{r.dropped && <span className="block text-xs">{t("dropped")}</span>}</td>
                <td className="px-2 py-1 text-right font-bold">{r.points}</td>
                <td className="whitespace-nowrap px-2 py-1 text-right">{r.wins}-{r.losses}</td>
                {(["omw", "gw", "ogw"] as const).map((k) => <td key={k} className="px-2 py-1 text-right last:pr-5 sm:last:pr-6">{pct(r[k])}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{t("tiebreak")}</p>
    </Card>
  );
}

/** One player's matches, newest first. It stays open while the page updates, so it always shows their next table. */
function PlayerCard({ view, roundNames, player, name, onClose }: { view: LiveView; roundNames: string[]; player: number; name: (p: number) => string; onClose: () => void }) {
  const t = useTranslations("live");
  const score = useScore();
  const s = view.standings.find((x) => x.player === player);
  const played = view.rounds.flatMap((r, i) => r.matches.filter((m) => m.a === player || m.b === player).map((m) => ({ m, label: roundNames[i]! }))).reverse();
  return (
    <Card className="space-y-3 border-brand/60">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <CardTitle className="break-words normal-case">{name(player)}</CardTitle>
          {s && s.wins + s.losses > 0 && <p className="text-sm text-muted-foreground">{t("rank", { rank: s.rank, points: s.points, wins: s.wins, losses: s.losses })}{s.dropped && ` · ${t("dropped")}`}</p>}
        </div>
        <Button type="button" variant="ghost" size="sm" onClick={onClose}>{t("close")}</Button>
      </div>
      <ul className="divide-y divide-border text-sm">
        {played.map(({ m, label }) => {
          const side: Side = m.a === player ? "a" : "b";
          const other = side === "a" ? m.b : m.a;
          const won = m.result && sideWins(m.result, side);
          return (
            <li key={label} className="flex items-center justify-between gap-3 py-2">
              <span className="min-w-0 break-words">
                <span className="block text-xs text-muted-foreground">{label}{m.table !== null && ` · ${t("table", { table: m.table })}`}</span>
                {other !== null ? <>{t("vs")} <span className="font-semibold">{name(other)}</span></> : score(m)}
              </span>
              {other !== null && <span className={cn("shrink-0 text-right", won ? "font-bold text-success" : "text-muted-foreground")}>{m.result ? `${won ? t("won") : t("lost")} · ${score(m, side)}` : t("open")}</span>}
            </li>
          );
        })}
      </ul>
    </Card>
  );
}
