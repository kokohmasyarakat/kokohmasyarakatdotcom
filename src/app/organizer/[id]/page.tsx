import { eq } from "drizzle-orm";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { AddAtDoor, CheckInList, PlayerList } from "@/components/organizer/players";
import { DraftPairings, OpButton, ResultSelect, RoundTimer } from "@/components/organizer/round";
import { FormatForm } from "@/components/organizer/format-form";
import { PageShell } from "@/components/page";
import { StatusBadge } from "@/components/tournaments/status-badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { MAX_SWISS_ROUNDS, tournaments, type RoundStage } from "@/db/schema";
import { engineInput, type LiveRoundRow, type LiveState, loadLiveEvent, publishedState } from "@/lib/live-events";
import { isAdmin } from "@/lib/master-admin";
import { confirmedEntrants, displayNames, requireOrganizer } from "@/lib/organizer";
import { getDb } from "@/lib/queries";
import { computeStandings, suggestedRounds } from "@/lib/tournament/swiss";
import { playersLeft } from "@/lib/tournament/top-cut";
import { cn } from "@/lib/utils";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getTranslations("organizer"))("title"), robots: { index: false } };
}

const TABS = ["round", "standings", "players", "settings"] as const;
type Tab = (typeof TABS)[number];
/** Minutes per match (question 10 in docs/live-tournament-plan.md); the TO can change them. */
const MINUTES = { 1: 30, 3: 50 } as const;

type Entrant = Awaited<ReturnType<typeof confirmedEntrants>>[number];

export default async function OrganizerPage({ params, searchParams }: PageProps<"/organizer/[id]">) {
  const { id } = await params;
  const { user } = await requireOrganizer(id);
  const sp = await searchParams;
  const db = await getDb();
  const [t, state, entrants] = await Promise.all([
    db.select({ name: tournaments.name, status: tournaments.status }).from(tournaments).where(eq(tournaments.id, id)).get(),
    loadLiveEvent(db, id),
    confirmedEntrants(db, id),
  ]);
  if (!t) notFound();
  const tr = await getTranslations("organizer");
  const tab: Tab = (TABS as readonly string[]).includes(String(sp.tab)) ? (sp.tab as Tab) : "round";
  const open = t.status === "in_progress" && state?.event.stage !== "locked";

  return (
    <PageShell
      title={t.name}
      actions={
        <>
          <StatusBadge status={t.status} />
          {isAdmin(user) && <Link href={`/admin/tournaments/${id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>{tr("toAdmin")}</Link>}
        </>
      }
    >
      {!state ? (
        <BeforeStart id={id} status={t.status} entrants={entrants} />
      ) : (
        <>
          <nav aria-label={tr("title")} className="grid grid-cols-4 gap-1 rounded-lg border border-border p-1">
            {TABS.map((x) => (
              <Link key={x} href={`/organizer/${id}?tab=${x}`} aria-current={x === tab ? "page" : undefined} className={cn("flex min-h-11 items-center justify-center rounded-md px-1 text-center font-cond text-sm font-bold uppercase", x === tab ? "bg-brand text-brand-foreground" : "hover:bg-muted")}>
                {tr(`tabs.${x}`)}
              </Link>
            ))}
          </nav>
          {t.status === "in_progress" && !open ? (
            <Card className="space-y-3">
              <p role="status" className="text-sm">{tr("lock.locked")}</p>
              <OpButton tournamentId={id} variant="outline" input={{ op: "unlock" }} confirm={tr("lock.unlockConfirm")}>{tr("lock.unlock")}</OpButton>
            </Card>
          ) : (
            !open && <p role="status" className="rounded-lg border border-border bg-muted p-3 text-sm">{tr("closed")}</p>
          )}
          {tab === "round" && <RoundTab id={id} state={state} entrants={entrants} open={open} selected={String(sp.r ?? "")} />}
          {tab === "standings" && <StandingsTab state={state} entrants={entrants} />}
          {tab === "players" && <PlayersTab id={id} state={state} entrants={entrants} open={open} />}
          {tab === "settings" && <SettingsTab id={id} state={state} open={open} />}
        </>
      )}
    </PageShell>
  );
}

async function BeforeStart({ id, status, entrants }: { id: string; status: string; entrants: Entrant[] }) {
  const tr = await getTranslations("organizer");
  const here = entrants.filter((e) => e.checkedIn).length;
  if (!["registration_open", "registration_closed", "in_progress"].includes(status)) return <EmptyState>{tr("start.notYet")}</EmptyState>;
  return (
    <>
      <Card className="space-y-4">
        <CardTitle>{tr("checkin.title", { here, total: entrants.length })}</CardTitle>
        <CheckInList tournamentId={id} players={entrants.map((e) => ({ id: e.id, name: e.displayName, checkedIn: Boolean(e.checkedIn) }))} />
      </Card>
      <Card className="space-y-4">
        <CardTitle>{tr("add.title")}</CardTitle>
        <AddAtDoor tournamentId={id} />
      </Card>
      <Card className="space-y-4">
        <CardTitle>{tr("start.title")}</CardTitle>
        {status === "registration_open" ? (
          <p className="text-sm">{tr("start.closeFirst")}</p>
        ) : here < 4 ? (
          <p className="text-sm">{tr("start.tooFew")}</p>
        ) : (
          // A new suggestion when the number of players changes.
          <FormatForm key={suggestedRounds(here)} tournamentId={id} players={here} initial={{ rounds: Math.min(suggestedRounds(here)!, MAX_SWISS_ROUNDS), topCut: 0, thirdPlaceMatch: false }} minRounds={1} maxRounds={MAX_SWISS_ROUNDS} />
        )}
      </Card>
    </>
  );
}

const nameLookup = async (entrants: Entrant[], state: LiveState) => {
  // Someone whose entry was changed after the start is still in the event.
  const missing = state.players.filter((p) => !entrants.some((e) => e.id === p.userId)).map((p) => p.userId);
  const extra = missing.length ? await displayNames(await getDb(), missing) : [];
  const names = new Map([...entrants, ...extra].map((e) => [e.id, e.displayName]));
  return (playerId: string) => names.get(playerId) ?? "?";
};

const roundKey = (r: { stage: RoundStage; round: number }) => `${r.stage}-${r.round}`;

async function RoundTab({ id, state, entrants, open, selected }: { id: string; state: LiveState; entrants: Entrant[]; open: boolean; selected: string }) {
  const tr = await getTranslations("organizer");
  const name = await nameLookup(entrants, state);
  const { event, rounds, matches } = state;
  // Swiss first, then the top cut; loadLiveEvent orders by round number only.
  const ordered = [...rounds.filter((r) => r.stage === "swiss"), ...rounds.filter((r) => r.stage === "top_cut")];
  const latest = ordered.at(-1);
  const current = ordered.find((r) => roundKey(r) === selected) ?? latest;
  const swissCount = ordered.filter((r) => r.stage === "swiss").length;
  const matchesOf = (r: LiveRoundRow) => matches.filter((m) => m.stage === r.stage && m.round === r.round);
  const firstCut = matches.filter((m) => m.stage === "top_cut" && m.round === 1).length;
  /** Swiss round 2, Semi-finals, Final. */
  const roundName = (r: { stage: RoundStage; round: number }) =>
    r.stage === "swiss" ? tr("round.swiss", { round: r.round }) : tr(`round.cut${playersLeft(firstCut, r.round) as 2 | 4 | 8}`);

  const left = latest ? matchesOf(latest).filter((m) => m.result === null).length : 0;
  const done = !latest || (latest.status === "published" && left === 0);
  const next: { stage: RoundStage; round: number } | null = !done
    ? null
    : event.stage === "swiss"
      ? swissCount < event.rounds ? { stage: "swiss", round: swissCount + 1 } : event.topCut ? { stage: "top_cut", round: 1 } : null
      : playersLeft(firstCut, latest!.round) > 2 ? { stage: "top_cut", round: latest!.round + 1 } : null;

  const list = current ? matchesOf(current) : [];
  const tables = list.filter((m) => m.playerB !== null);
  const byes = list.filter((m) => m.result?.kind === "bye");
  const missed = list.filter((m) => m.result?.kind === "missed");
  const isLatest = current === latest;
  const untouched = tables.every((m) => m.result === null);

  return (
    <>
      {open && next && (
        <Card className="space-y-3">
          <p className="text-sm">{latest ? tr("round.allIn") : tr("round.first")}</p>
          <OpButton tournamentId={id} input={{ op: "create", ...next }} size="full">
            {next.stage === "top_cut" && next.round === 1 ? tr("round.createCut", { size: event.topCut }) : tr("round.create", { name: roundName(next) })}
          </OpButton>
        </Card>
      )}
      {open && done && !next && (
        <Card className="space-y-3">
          <p role="status" className="text-sm">{tr("round.finished")}</p>
          <OpButton tournamentId={id} size="full" input={{ op: "lock" }} confirm={tr("lock.confirm")}>{tr("lock.submit")}</OpButton>
        </Card>
      )}
      {ordered.length > 1 && (
        <nav aria-label={tr("round.pick")} className="flex flex-wrap gap-2">
          {ordered.map((r) => (
            <Link key={roundKey(r)} href={`/organizer/${id}?r=${roundKey(r)}`} aria-current={r === current ? "page" : undefined} className={buttonVariants({ variant: r === current ? "primary" : "outline", size: "sm" })}>{roundName(r)}</Link>
          ))}
        </nav>
      )}
      {current && (
        <Card className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle>{current.stage === "swiss" ? tr("round.of", { round: current.round, rounds: event.rounds }) : roundName(current)}</CardTitle>
            <span className="text-sm text-muted-foreground">
              {current.status === "draft" ? tr("round.draft") : tr("round.progress", { done: tables.filter((m) => m.result).length, total: tables.length })}
            </span>
          </div>
          {current.status === "published" && isLatest && open && (
            <RoundTimer tournamentId={id} stage={current.stage} round={current.round} endsAt={current.endsAt?.getTime() ?? null} minutes={MINUTES[event.bestOf]} />
          )}
          {current.status === "draft" && current.stage === "swiss" && open ? (
            <DraftPairings
              key={current.attempt}
              tournamentId={id}
              round={current.round}
              matches={[...tables, ...byes].map((m) => ({ id: m.id, table: m.tableNo, a: { id: m.playerA, name: name(m.playerA) }, b: m.playerB ? { id: m.playerB, name: name(m.playerB) } : null }))}
            />
          ) : (
            <ol className="divide-y divide-border">
              {tables.map((m) => (
                <li key={m.id} className="space-y-2 py-3 first:pt-0">
                  <p className="flex items-baseline gap-3">
                    <span className="shrink-0 font-cond text-sm font-bold uppercase text-muted-foreground">{tr("round.table", { table: m.tableNo! })}</span>
                    <span className="min-w-0 break-words font-semibold">{name(m.playerA)} <span className="font-normal text-muted-foreground">{tr("round.vs")}</span> {name(m.playerB!)}</span>
                  </p>
                  {current.stage === "top_cut" && firstCut > 1 && tables.length === 2 && playersLeft(firstCut, current.round) === 2 && <p className="text-xs text-muted-foreground">{tr(m.tableNo === 1 ? "round.final" : "round.third")}</p>}
                  {current.status === "published" && (
                    <ResultSelect
                      tournamentId={id}
                      matchId={m.id}
                      a={name(m.playerA)}
                      b={name(m.playerB!)}
                      result={m.result}
                      bestOf={event.bestOf}
                      topCut={m.stage === "top_cut"}
                      canClear={isLatest}
                      disabled={!open || m.stage !== event.stage || (m.stage === "top_cut" && !isLatest)}
                    />
                  )}
                </li>
              ))}
              {byes.map((m) => <li key={m.id} className="py-3 text-sm">{tr("round.bye", { name: name(m.playerA) })}</li>)}
            </ol>
          )}
          {missed.length > 0 && <p className="text-sm text-muted-foreground">{tr("round.missed", { names: missed.map((m) => name(m.playerA)).join(", ") })}</p>}
          {open && isLatest && (
            <div className="flex flex-wrap gap-2 border-t border-border pt-4">
              {current.status === "draft" && <OpButton tournamentId={id} input={{ op: "publish", stage: current.stage, round: current.round }}>{tr("round.publish")}</OpButton>}
              {current.stage === "swiss" && untouched && (
                <OpButton tournamentId={id} variant="outline" input={{ op: "redraw", round: current.round, attempt: current.attempt }} confirm={tr(current.status === "published" ? "round.redrawPublished" : current.round === 1 ? "round.redrawFirst" : "round.redrawLater")}>{tr("round.redraw")}</OpButton>
              )}
              {current.stage === "top_cut" && untouched && (
                <OpButton tournamentId={id} variant="outline" input={{ op: "removeCut", round: current.round }} confirm={tr("round.removeCutConfirm")}>{tr("round.removeCut")}</OpButton>
              )}
            </div>
          )}
        </Card>
      )}
    </>
  );
}

async function StandingsTab({ state, entrants }: { state: LiveState; entrants: Entrant[] }) {
  const tr = await getTranslations("organizer");
  const locale = await getLocale();
  const name = await nameLookup(entrants, state);
  const e = engineInput(publishedState(state));
  const rows = computeStandings({ players: e.players, matches: e.swiss, bestOf: e.bestOf, seed: e.seed });
  const pct = (n: number) => n.toLocaleString(locale, { style: "percent", minimumFractionDigits: 1, maximumFractionDigits: 1 });
  return (
    <Card className="space-y-3">
      <CardTitle>{tr("standings.title")}</CardTitle>
      <div className="-mx-5 overflow-x-auto sm:-mx-6">
        <table className="w-full text-left text-sm tabular-nums">
          <thead className="border-y border-border bg-white/[0.04] font-cond text-xs uppercase tracking-wider text-muted-foreground">
            <tr>
              <th scope="col" className="py-2 pl-5 pr-2 sm:pl-6">#</th>
              <th scope="col" className="px-2 py-2">{tr("standings.player")}</th>
              <th scope="col" className="px-2 py-2 text-right">{tr("standings.points")}</th>
              <th scope="col" className="px-2 py-2 text-right">{tr("standings.record")}</th>
              <th scope="col" className="px-2 py-2 text-right">OMW%</th>
              <th scope="col" className="px-2 py-2 text-right">GW%</th>
              <th scope="col" className="py-2 pl-2 pr-5 text-right sm:pr-6">OGW%</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border">
            {rows.map((r) => (
              <tr key={r.playerId} className={r.dropped ? "text-muted-foreground" : undefined}>
                <td className="py-2.5 pl-5 pr-2 sm:pl-6">{r.rank}</td>
                <td className="px-2 py-2.5 font-medium">{name(r.playerId)}{r.dropped && <span className="block text-xs font-normal">{tr("players.dropped")}</span>}</td>
                <td className="px-2 py-2.5 text-right font-bold">{r.points}</td>
                <td className="whitespace-nowrap px-2 py-2.5 text-right">{r.wins}-{r.losses}</td>
                {[r.omw, r.gw, r.ogw].map((n, i) => <td key={i} className={cn("px-2 py-2.5 text-right", i === 2 && "pr-5 sm:pr-6")}>{pct(n)}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

async function PlayersTab({ id, state, entrants, open }: { id: string; state: LiveState; entrants: Entrant[]; open: boolean }) {
  const tr = await getTranslations("organizer");
  const name = await nameLookup(entrants, state);
  const swiss = state.event.stage === "swiss";
  const players = state.players.map((p) => ({ id: p.userId, name: name(p.userId), dropped: p.dropped })).sort((a, b) => a.name.localeCompare(b.name));
  const waiting = entrants.filter((e) => !state.players.some((p) => p.userId === e.id));
  return (
    <>
      <Card className="space-y-4">
        <CardTitle>{tr("players.title", { active: players.filter((p) => !p.dropped).length, total: players.length })}</CardTitle>
        <p className="text-sm text-muted-foreground">{tr("players.hint")}</p>
        <PlayerList tournamentId={id} players={players} canDrop={open} canReturn={open && swiss} />
      </Card>
      {open && swiss && (
        <Card className="space-y-4">
          <CardTitle>{tr("add.late")}</CardTitle>
          <p className="text-sm text-muted-foreground">{tr("add.lateHint")}</p>
          {waiting.length > 0 && (
            <ul className="divide-y divide-border">
              {waiting.map((e) => (
                <li key={e.id} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 break-words">{e.displayName}</span>
                  <OpButton tournamentId={id} size="sm" variant="outline" input={{ op: "late", userId: e.id }}>{tr("add.enter")}</OpButton>
                </li>
              ))}
            </ul>
          )}
          <AddAtDoor tournamentId={id} />
        </Card>
      )}
    </>
  );
}

async function SettingsTab({ id, state, open }: { id: string; state: LiveState; open: boolean }) {
  const tr = await getTranslations("organizer");
  const { event } = state;
  const drawn = state.rounds.filter((r) => r.stage === "swiss").length;
  return (
    <Card className="space-y-4">
      <CardTitle>{tr("tabs.settings")}</CardTitle>
      <p className="text-sm">{tr("settings.bestOf", { n: event.bestOf })}</p>
      {open && event.stage === "swiss" ? (
        <FormatForm tournamentId={id} initial={{ rounds: event.rounds, topCut: event.topCut, thirdPlaceMatch: event.thirdPlaceMatch }} minRounds={Math.max(1, drawn)} maxRounds={MAX_SWISS_ROUNDS} />
      ) : (
        <p className="text-sm">{tr("settings.fixed", { rounds: event.rounds, cut: event.topCut ? `Top ${event.topCut}` : tr("format.noCut") })}</p>
      )}
    </Card>
  );
}
