"use client";

import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { addPlayer, bulkEntryAction, entryAction, searchPlayers, type PlayerMatch } from "@/app/admin/entries/actions";
import { Button } from "@/components/ui/button";
import { Select } from "@/components/ui/controls";
import { FormMessage } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import type { PAYMENT_STATUSES } from "@/db/schema";
import { ADMIN_TRANSITIONS, BULK_CHUNK, type RegistrationStatus } from "@/lib/domain/registration-status";

type Payment = (typeof PAYMENT_STATUSES)[number];

function useEntry(entryId: string) {
  const te = useTranslations("admin.entries.errors");
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const run = (input: unknown, after?: () => void) =>
    start(async () => {
      setError(null);
      const r = await entryAction(entryId, input);
      if (!r.ok) return setError(te(r.error));
      after?.();
      router.refresh();
    });
  return { pending, error, run };
}

/** Buttons for the status changes ADMIN_TRANSITIONS allows from the current status. */
export function EntryStatusActions({ entryId, status }: { entryId: string; status: RegistrationStatus }) {
  const t = useTranslations("admin.entries.actions");
  const { pending, error, run } = useEntry(entryId);
  const moves = ADMIN_TRANSITIONS[status];
  if (moves.length === 0) return null;
  return (
    <div className="space-y-1">
      <div className="flex flex-wrap gap-1">
        {moves.map((to) => (
          <Button key={to} type="button" size="sm" variant={to === "rejected" ? "ghost" : "outline"} disabled={pending} onClick={() => run({ op: "status", to })} className="h-8 px-2 text-xs">
            {t(to)}
          </Button>
        ))}
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

export function PaymentSelect({ entryId, value }: { entryId: string; value: Payment }) {
  const t = useTranslations("entry.payment");
  const tl = useTranslations("admin.entries");
  const { pending, error, run } = useEntry(entryId);
  return (
    <div>
      <Select aria-label={tl("payment")} defaultValue={value} disabled={pending} onChange={(e) => run({ op: "payment", to: e.target.value })} className="min-h-9 w-32 text-sm">
        {(["not_required", "unpaid", "paid", "refunded"] as const).map((p) => (
          <option key={p} value={p}>{t(p)}</option>
        ))}
      </Select>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

export function SeedInput({ entryId, value }: { entryId: string; value: number | null }) {
  const t = useTranslations("admin.entries");
  const { pending, error, run } = useEntry(entryId);
  return (
    <div>
      <Input
        aria-label={t("seed")}
        type="number"
        min={1}
        inputMode="numeric"
        defaultValue={value ?? ""}
        disabled={pending}
        className="h-9 w-20 text-sm"
        onBlur={(e) => {
          const v = e.target.value.trim();
          const seed = v === "" ? null : Number(v);
          if (seed !== value) run({ op: "seed", seed });
        }}
      />
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

export function CheckInToggle({ entryId, checkedIn, enabled }: { entryId: string; checkedIn: boolean; enabled: boolean }) {
  const t = useTranslations("admin.entries");
  const { pending, error, run } = useEntry(entryId);
  return (
    <div>
      <label className="inline-flex min-h-9 items-center gap-2 text-sm">
        <input type="checkbox" className="size-5 accent-[var(--color-brand)]" checked={checkedIn} disabled={pending || (!enabled && !checkedIn)} onChange={(e) => run({ op: "checkin", checkedIn: e.target.checked })} />
        {t("checkedIn")}
      </label>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

export function AdminNote({ entryId, value }: { entryId: string; value: string | null }) {
  const t = useTranslations("admin.entries");
  const [open, setOpen] = useState(false);
  const [text, setText] = useState(value ?? "");
  const { pending, error, run } = useEntry(entryId);
  if (!open)
    return (
      <button type="button" className="text-left text-xs text-muted-foreground hover:underline" onClick={() => setOpen(true)}>
        {value ? <span className="whitespace-pre-line">{value}</span> : t("addNote")}
      </button>
    );
  return (
    <div className="space-y-1">
      <Input aria-label={t("adminNote")} value={text} maxLength={1000} onChange={(e) => setText(e.target.value)} className="h-9 text-sm" />
      <div className="flex gap-1">
        <Button type="button" size="sm" className="h-8 px-2 text-xs" disabled={pending} onClick={() => run({ op: "note", note: text }, () => setOpen(false))}>{t("saveNote")}</Button>
        <Button type="button" size="sm" variant="ghost" className="h-8 px-2 text-xs" onClick={() => setOpen(false)}>{t("cancel")}</Button>
      </div>
      {error && <p className="text-xs text-danger">{error}</p>}
    </div>
  );
}

/** Add a player picked by searching name, display name or email, or a walk-in without an account. */
export function AddPlayerForm({ tournamentId }: { tournamentId: string }) {
  const t = useTranslations("admin.entries.add");
  const router = useRouter();
  const [mode, setMode] = useState<"existing" | "walkin">("existing");
  const [query, setQuery] = useState("");
  const [matches, setMatches] = useState<PlayerMatch[]>([]);
  const [name, setName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();

  // Search as the admin types (after a short pause), across name, display name and email.
  useEffect(() => {
    if (mode !== "existing" || query.trim().length < 2) return; // the list is hidden below 2 characters
    let live = true;
    const timer = setTimeout(async () => {
      const found = await searchPlayers(tournamentId, query);
      if (live) setMatches(found);
    }, 250);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [mode, query, tournamentId]);

  const add = (input: unknown, reset: () => void) =>
    start(async () => {
      setMsg(null);
      const r = await addPlayer(tournamentId, input);
      if (!r.ok) return setMsg({ kind: "error", text: t(`errors.${r.error}`) });
      reset();
      setMsg({ kind: "success", text: r.invited ? t("addedInvited") : t("added") });
      router.refresh();
    });

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2 text-sm" role="radiogroup" aria-label={t("title")}>
        {(["existing", "walkin"] as const).map((m) => (
          <label key={m} className="inline-flex min-h-9 cursor-pointer items-center gap-2">
            <input type="radio" name="mode" checked={mode === m} onChange={() => setMode(m)} className="accent-[var(--color-brand)]" />
            {t(m)}
          </label>
        ))}
      </div>
      {mode === "existing" ? (
        <div className="space-y-2">
          <Input type="search" placeholder={t("searchPlaceholder")} aria-label={t("search")} value={query} onChange={(e) => setQuery(e.target.value)} />
          {query.trim().length >= 2 && (
            <ul className="divide-y divide-border rounded-lg border border-border" aria-live="polite">
              {matches.length === 0 && <li className="px-3 py-2 text-sm text-muted-foreground">{t("noMatches")}</li>}
              {matches.map((m) => (
                <li key={m.id} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                  <span>
                    <span className="font-semibold">{m.displayName}</span>
                    <span className="ml-2 text-muted-foreground">{[m.name, m.email].filter(Boolean).join(" · ")}</span>
                  </span>
                  {m.entered ? (
                    <span className="text-xs text-muted-foreground">{t("alreadyIn")}</span>
                  ) : (
                    <Button type="button" size="sm" disabled={pending} onClick={() => add({ mode: "existing", userId: m.id }, () => setQuery(""))}>{t("submit")}</Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            add({ mode: "walkin", name, displayName, email: email.trim() }, () => (setName(""), setDisplayName(""), setEmail("")));
          }}
        >
          <div className="grid gap-2 sm:grid-cols-3">
            <Input required minLength={2} placeholder={t("namePlaceholder")} aria-label={t("name")} value={name} onChange={(e) => setName(e.target.value)} />
            <Input required pattern="[A-Za-z0-9_.]{3,30}" placeholder={t("displayNamePlaceholder")} aria-label={t("displayName")} value={displayName} onChange={(e) => setDisplayName(e.target.value)} />
            <Input type="email" placeholder={t("walkinEmailPlaceholder")} aria-label={t("walkinEmail")} value={email} onChange={(e) => setEmail(e.target.value)} />
          </div>
          <p className="text-xs text-muted-foreground">{t("walkinHint")}</p>
          <Button type="submit" size="sm" disabled={pending}>{t("submit")}</Button>
        </form>
      )}
      {mode === "existing" && <p className="text-xs text-muted-foreground">{t("existingHint")}</p>}
      {msg && <FormMessage kind={msg.kind}>{msg.text}</FormMessage>}
    </div>
  );
}

const BULK = {
  confirm: { op: "status", to: "confirmed" },
  waitlist: { op: "status", to: "waitlisted" },
  reject: { op: "status", to: "rejected" },
  noShow: { op: "status", to: "no_show" },
  checkIn: { op: "checkin", checkedIn: true },
  undoCheckIn: { op: "checkin", checkedIn: false },
  paid: { op: "payment", to: "paid" },
  unpaid: { op: "payment", to: "unpaid" },
} as const;

/** Ticks every row's checkbox (the boxes are plain inputs named "entry" in the server-rendered table). */
export function SelectAllEntries() {
  const t = useTranslations("admin.entries.bulk");
  return (
    <input
      id="entries-select-all"
      type="checkbox"
      aria-label={t("selectAll")}
      className="size-5 accent-[var(--color-brand)]"
      onChange={(e) => {
        document.querySelectorAll<HTMLInputElement>('input[name="entry"]').forEach((box) => (box.checked = e.target.checked));
        document.dispatchEvent(new Event("entries-selection"));
      }}
    />
  );
}

/** Applies one action to every ticked entry. */
export function BulkEntryBar() {
  const t = useTranslations("admin.entries.bulk");
  const router = useRouter();
  const [action, setAction] = useState<keyof typeof BULK | "">("");
  const [selected, setSelected] = useState(0);
  const [msg, setMsg] = useState<{ kind: "error" | "success"; text: string } | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    const count = () => setSelected(document.querySelectorAll('input[name="entry"]:checked').length);
    document.addEventListener("change", count);
    document.addEventListener("entries-selection", count);
    return () => {
      document.removeEventListener("change", count);
      document.removeEventListener("entries-selection", count);
    };
  }, []);

  const apply = () => {
    if (!action) return;
    const ids = [...document.querySelectorAll<HTMLInputElement>('input[name="entry"]:checked')].map((b) => b.value);
    if (ids.length === 0 || !window.confirm(t("confirm", { action: t(`actions.${action}`), count: ids.length }))) return;
    start(async () => {
      setMsg(null);
      const r = { done: 0, failed: 0 };
      for (let i = 0; i < ids.length; i += BULK_CHUNK) {
        const part = await bulkEntryAction(ids.slice(i, i + BULK_CHUNK), BULK[action]);
        r.done += part.done;
        r.failed += part.failed;
      }
      setMsg({ kind: r.failed ? "error" : "success", text: t("result", { done: r.done, failed: r.failed }) });
      document.querySelectorAll<HTMLInputElement>('input[name="entry"], #entries-select-all').forEach((b) => (b.checked = false));
      setSelected(0);
      router.refresh();
    });
  };

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/50 p-2 text-sm">
      <span className="font-medium">{t("selected", { count: selected })}</span>
      <Select aria-label={t("action")} value={action} onChange={(e) => setAction(e.target.value as keyof typeof BULK | "")} className="min-h-9 w-52 text-sm">
        <option value="">{t("choose")}</option>
        {(Object.keys(BULK) as (keyof typeof BULK)[]).map((k) => <option key={k} value={k}>{t(`actions.${k}`)}</option>)}
      </Select>
      <Button type="button" size="sm" disabled={pending || !action || selected === 0} onClick={apply}>{t("apply")}</Button>
      {msg && <FormMessage kind={msg.kind}>{msg.text}</FormMessage>}
    </div>
  );
}
