import { eq } from "drizzle-orm";
import { Download } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import { AddPlayerForm, AdminNote, BulkEntryBar, CheckInToggle, EntryStatusActions, PaymentSelect, SeedInput, SelectAllEntries } from "@/components/admin/entry-controls";
import { PageShell } from "@/components/page";
import { EntryStatusBadge } from "@/components/tournaments/entry-badges";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardTitle, EmptyState } from "@/components/ui/card";
import { REGISTRATION_STATUSES, tournaments } from "@/db/schema";
import { adminEntries, getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Admin", robots: { index: false } };

const FILTERS = ["active", ...REGISTRATION_STATUSES, "all"] as const;
type Filter = (typeof FILTERS)[number];

export default async function EntriesPage({ params, searchParams }: PageProps<"/admin/tournaments/[id]/entries">) {
  await requireAdmin();
  const { id } = await params;
  const sp = await searchParams;
  const filter: Filter = (FILTERS as readonly string[]).includes(String(sp.status)) ? (sp.status as Filter) : "active";
  const q = typeof sp.q === "string" ? sp.q.trim().toLowerCase() : "";
  const db = await getDb();
  const t = await db.select().from(tournaments).where(eq(tournaments.id, id)).get();
  if (!t) notFound();
  const tr = await getTranslations("admin.entries");
  const ts = await getTranslations("entry.status");
  const all = await adminEntries(id);

  const count = (s: string) => all.filter((e) => e.status === s).length;
  const unpaid = all.filter((e) => e.paymentStatus === "unpaid" && ["pending", "confirmed", "waitlisted"].includes(e.status)).length;
  const shown = all
    .filter((e) => (filter === "all" ? true : filter === "active" ? ["pending", "confirmed", "waitlisted"].includes(e.status) : e.status === filter))
    .filter((e) => !q || [e.displayName, e.name, e.email.endsWith(".invalid") ? "" : e.email, e.phone ?? "", e.city ?? ""].some((v) => v.toLowerCase().includes(q)));
  let waitRank = 0;
  const rank = new Map(all.filter((e) => e.status === "waitlisted").map((e) => [e.id, ++waitRank]));
  const href = (f: Filter) => `/admin/tournaments/${id}/entries?status=${f}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

  return (
    <PageShell
      wide
      title={tr("title", { name: t.name })}
      actions={
        <div className="flex flex-wrap gap-2">
          <Link href={`/admin/tournaments/${id}`} className={buttonVariants({ variant: "ghost", size: "sm" })}>{tr("back")}</Link>
          <a href={`/api/admin/tournaments/${id}/entries`} className={buttonVariants({ variant: "outline", size: "sm" })}>
            <Download aria-hidden className="size-4" /> {tr("csv")}
          </a>
        </div>
      }
    >
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [tr("stats.confirmed"), t.capacity ? `${count("confirmed")} / ${t.capacity}` : String(count("confirmed"))],
          [tr("stats.pending"), String(count("pending"))],
          [tr("stats.waitlisted"), String(count("waitlisted"))],
          [tr("stats.unpaid"), String(unpaid)],
        ].map(([label, value]) => (
          <Card key={label} className="p-4">
            <p className="text-xs text-muted-foreground">{label}</p>
            <p className="text-2xl font-bold tabular-nums">{value}</p>
          </Card>
        ))}
      </div>

      <Card>
        <CardTitle className="mb-3">{tr("add.title")}</CardTitle>
        <AddPlayerForm tournamentId={id} />
      </Card>

      <Card className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {FILTERS.map((f) => (
            <Link key={f} href={href(f)} className={cn("rounded-full px-3 py-1 text-sm", f === filter ? "bg-foreground text-background" : "bg-muted hover:bg-border")}>
              {f === "active" || f === "all" ? tr(`filters.${f}`) : ts(f)}
            </Link>
          ))}
        </div>
        <form className="flex gap-2" action={`/admin/tournaments/${id}/entries`}>
          <input type="hidden" name="status" value={filter} />
          <input name="q" defaultValue={q} placeholder={tr("search")} aria-label={tr("search")} className="h-10 w-full max-w-sm rounded-lg border border-border bg-surface px-3 text-sm" />
          <button className={buttonVariants({ variant: "outline", size: "sm" })}>{tr("searchButton")}</button>
        </form>

        {shown.length === 0 ? (
          <EmptyState>{tr("empty")}</EmptyState>
        ) : (
          <div className="space-y-3">
          <BulkEntryBar />
          <div className="-mx-4 overflow-x-auto sm:mx-0">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-border text-xs text-muted-foreground">
                <tr>
                  <th className="w-8 px-2 py-2"><SelectAllEntries /></th>
                  <th className="px-2 py-2 font-medium">{tr("player")}</th>
                  <th className="px-2 py-2 font-medium">{tr("status")}</th>
                  <th className="px-2 py-2 font-medium">{tr("payment")}</th>
                  <th className="px-2 py-2 font-medium">{tr("seed")}</th>
                  <th className="px-2 py-2 font-medium">{tr("checkIn")}</th>
                  <th className="px-2 py-2 font-medium">{tr("notes")}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border align-top">
                {shown.map((e) => (
                  <tr key={e.id}>
                    <td className="px-2 py-3"><input type="checkbox" name="entry" value={e.id} aria-label={tr("bulk.select", { name: e.displayName })} className="size-5 accent-[var(--color-brand)]" /></td>
                    <td className="px-2 py-3">
                      <p className="font-semibold">{e.displayName}</p>
                      <p className="text-xs text-muted-foreground">{e.name}</p>
                      {!e.email.endsWith(".invalid") && <p className="text-xs text-muted-foreground">{e.email}</p>}
                      {e.email.startsWith("walkin+") && <p className="text-xs text-muted-foreground">{tr("walkin")}</p>}
                      {e.phone && <p className="text-xs text-muted-foreground">{e.phone}</p>}
                      {e.city && <p className="text-xs text-muted-foreground">{e.city}</p>}
                    </td>
                    <td className="space-y-2 px-2 py-3">
                      <div className="flex items-center gap-2">
                        <EntryStatusBadge status={e.status} />
                        {rank.has(e.id) && <span className="text-xs text-muted-foreground">#{rank.get(e.id)}</span>}
                      </div>
                      <EntryStatusActions key={e.status} entryId={e.id} status={e.status} />
                    </td>
                    <td className="px-2 py-3"><PaymentSelect key={e.paymentStatus} entryId={e.id} value={e.paymentStatus} /></td>
                    <td className="px-2 py-3"><SeedInput key={String(e.seed)} entryId={e.id} value={e.seed} /></td>
                    <td className="px-2 py-3"><CheckInToggle entryId={e.id} checkedIn={Boolean(e.checkedInAt)} enabled={e.status === "confirmed"} /></td>
                    <td className="max-w-56 space-y-1 px-2 py-3">
                      {e.playerNote && <p className="text-xs"><span className="font-medium">{tr("playerNote")}:</span> {e.playerNote}</p>}
                      <AdminNote entryId={e.id} value={e.adminNote} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          </div>
        )}
      </Card>
    </PageShell>
  );
}
