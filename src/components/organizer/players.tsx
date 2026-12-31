"use client";

import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { searchAccounts } from "@/app/organizer/actions";
import { OpButton } from "@/components/organizer/round";
import { useOp } from "@/components/organizer/use-op";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

function useFilter<T extends { name: string }>(rows: T[]) {
  const t = useTranslations("organizer.players");
  const [q, setQ] = useState("");
  const box = rows.length > 8 && <Input type="search" aria-label={t("filter")} placeholder={t("filter")} value={q} onChange={(e) => setQ(e.target.value)} />;
  return { box, shown: rows.filter((r) => r.name.toLowerCase().includes(q.trim().toLowerCase())) };
}

/** Everyone with a confirmed entry; one tap checks a player in or out. */
export function CheckInList({ tournamentId, players }: { tournamentId: string; players: { id: string; name: string; checkedIn: boolean }[] }) {
  const t = useTranslations("organizer");
  const { box, shown } = useFilter(players);
  if (players.length === 0) return <p className="text-sm text-muted-foreground">{t("checkin.empty")}</p>;
  return (
    <div className="space-y-3">
      {box}
      <ul className="divide-y divide-border">
        {shown.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2">
            <span className={cn("min-w-0 break-words", p.checkedIn && "font-semibold")}>{p.name}</span>
            <OpButton tournamentId={tournamentId} size="sm" variant={p.checkedIn ? "ghost" : "outline"} input={{ op: "checkin", userId: p.id, checkedIn: !p.checkedIn }}>
              {p.checkedIn ? <><span className="text-success">✓ {t("checkin.here")}</span><span className="sr-only">, {t("checkin.undo", { name: p.name })}</span></> : <>{t("checkin.do")}<span className="sr-only"> {p.name}</span></>}
            </OpButton>
          </li>
        ))}
      </ul>
    </div>
  );
}

export function PlayerList({ tournamentId, players, canDrop, canReturn }: { tournamentId: string; players: { id: string; name: string; dropped: boolean }[]; canDrop: boolean; canReturn: boolean }) {
  const t = useTranslations("organizer.players");
  const { box, shown } = useFilter(players);
  return (
    <div className="space-y-3">
      {box}
      <ul className="divide-y divide-border">
        {shown.map((p) => (
          <li key={p.id} className="flex items-center justify-between gap-3 py-2">
            <span className={cn("min-w-0 break-words", p.dropped && "text-muted-foreground")}>{p.name}{p.dropped && <span className="block text-xs">{t("dropped")}</span>}</span>
            {(p.dropped ? canReturn : canDrop) && (
              <OpButton tournamentId={tournamentId} size="sm" variant={p.dropped ? "outline" : "ghost"} input={{ op: "drop", userId: p.id, dropped: !p.dropped }} confirm={t(p.dropped ? "returnConfirm" : "dropConfirm", { name: p.name })}>
                {t(p.dropped ? "return" : "drop")}<span className="sr-only"> {p.name}</span>
              </OpButton>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Adds someone at the door: an account found by display name, or a walk-in without one. */
export function AddAtDoor({ tournamentId }: { tournamentId: string }) {
  const t = useTranslations("organizer");
  const { pending, error, run } = useOp(tournamentId);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState<{ query: string; accounts: { id: string; displayName: string }[] } | null>(null);
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [added, setAdded] = useState<string | null>(null);

  useEffect(() => {
    if (query.trim().length < 2) return;
    let live = true;
    const timer = setTimeout(async () => {
      const accounts = await searchAccounts(tournamentId, query).catch(() => []);
      if (live) setFound({ query, accounts });
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, tournamentId]);

  return (
    <div className="space-y-4">
      {error && <FormMessage kind="error">{t(`errors.${error}`)}</FormMessage>}
      {added && !error && <FormMessage kind="success">{t("add.added", { name: added })}</FormMessage>}
      <div className="space-y-2">
        <label htmlFor="find-account" className="block text-sm font-medium">{t("add.account")}</label>
        <Input id="find-account" type="search" autoComplete="off" placeholder={t("add.accountPlaceholder")} value={query} onChange={(e) => setQuery(e.target.value)} />
        {query.trim().length >= 2 && found?.query === query && (
          <ul aria-live="polite" className="divide-y divide-border rounded-lg border border-border">
            {found.accounts.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">{t("add.none")}</li>}
            {found.accounts.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                <span className="min-w-0 break-words font-semibold">{a.displayName}</span>
                <Button type="button" size="sm" disabled={pending} onClick={() => (setAdded(null), run({ op: "add", userId: a.id }, { done: () => (setQuery(""), setAdded(a.displayName)) }))}>{t("add.submit")}<span className="sr-only"> {a.displayName}</span></Button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <form
        className="space-y-2 border-t border-border pt-4"
        onSubmit={(e) => {
          e.preventDefault();
          setAdded(null);
          run({ op: "walkin", name, displayName }, { done: () => (setName(""), setDisplayName(""), setAdded(displayName)) });
        }}
      >
        <p className="text-sm font-medium">{t("add.walkin")}</p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Input required minLength={2} placeholder={t("add.name")} aria-label={t("add.name")} value={name} onChange={(e) => setName(e.target.value)} />
          <Input required pattern="[A-Za-z0-9_.]{3,30}" title={t("add.displayNameHint")} placeholder={t("add.displayName")} aria-label={t("add.displayName")} autoCapitalize="none" value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
        </div>
        <p className="text-xs text-muted-foreground">{t("add.displayNameHint")}</p>
        <Button type="submit" variant="outline" disabled={pending}>{t("add.walkinSubmit")}</Button>
      </form>
    </div>
  );
}
