"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { searchPlayers, type PlayerMatch } from "@/app/admin/entries/actions";
import { setTournamentOrganizer } from "@/app/admin/tournaments/actions";
import { Button } from "@/components/ui/button";
import { FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

/** The accounts that may run this tournament's live event, besides the master admins. */
export function Organizers({ tournamentId, organizers }: { tournamentId: string; organizers: { id: string; displayName: string; name: string }[] }) {
  const t = useTranslations("admin.organizers");
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [failed, setFailed] = useState(false);
  const [pending, start] = useTransition();

  useEffect(() => {
    if (query.trim().length < 2) return;
    let live = true;
    const timer = setTimeout(async () => {
      const found = await searchPlayers(tournamentId, query);
      if (live) setMatches(found);
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [query, tournamentId]);

  const set = (userId: string, on: boolean) =>
    start(async () => {
      const r = await setTournamentOrganizer(tournamentId, userId, on);
      setFailed(!r.ok);
      if (r.ok && on) setQuery("");
      router.refresh();
    });
  // Someone without an email cannot log in, so they cannot be a TO.
  const shown = matches.filter((m) => m.email && !organizers.some((o) => o.id === m.id));

  return (
    <div className="space-y-3">
      <p className="text-xs text-muted-foreground">{t("hint")}</p>
      {organizers.length === 0 && <p className="text-sm">{t("none")}</p>}
      <ul className="divide-y divide-border">
        {organizers.map((o) => (
          <li key={o.id} className="flex items-center justify-between gap-2 py-1.5 text-sm">
            <span className="min-w-0 break-words"><span className="font-semibold">{o.displayName}</span> <span className="text-muted-foreground">{o.name}</span></span>
            <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={() => set(o.id, false)}>{t("remove")}<span className="sr-only"> {o.displayName}</span></Button>
          </li>
        ))}
      </ul>
      <label htmlFor="organizer-search" className="block text-sm font-medium">{t("search")}</label>
      <Input id="organizer-search" type="search" autoComplete="off" placeholder={t("searchPlaceholder")} value={query} onChange={(e) => setQuery(e.target.value)} />
      {query.trim().length >= 2 && shown.length > 0 && (
        <ul aria-live="polite" className="divide-y divide-border rounded-lg border border-border">
          {shown.map((m) => (
            <li key={m.id} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
              <span className="min-w-0 break-words"><span className="font-semibold">{m.displayName}</span> <span className="text-muted-foreground">{m.name} · {m.email}</span></span>
              <Button type="button" size="sm" disabled={pending} onClick={() => set(m.id, true)}>{t("add")}<span className="sr-only"> {m.displayName}</span></Button>
            </li>
          ))}
        </ul>
      )}
      {failed && <FormMessage kind="error">{t("failed")}</FormMessage>}
    </div>
  );
}
