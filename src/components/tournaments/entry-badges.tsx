import { getTranslations } from "next-intl/server";
import type { PAYMENT_STATUSES } from "@/db/schema";
import type { RegistrationStatus } from "@/lib/domain/registration-status";
import { cn } from "@/lib/utils";

const entryTone: Record<RegistrationStatus, string> = {
  pending: "bg-amber-400/15 text-amber-300",
  confirmed: "bg-green-400/15 text-green-300",
  waitlisted: "bg-sky-400/15 text-sky-300",
  withdrawn: "bg-white/10 text-muted-foreground",
  rejected: "bg-red-500/15 text-red-300",
  no_show: "bg-white/10 text-muted-foreground",
};
const payTone: Record<(typeof PAYMENT_STATUSES)[number], string> = {
  not_required: "bg-white/5 text-muted-foreground",
  unpaid: "bg-red-500/10 text-red-300 ring-1 ring-red-400/40",
  paid: "bg-green-500/10 text-green-300 ring-1 ring-green-400/40",
  refunded: "bg-white/5 text-muted-foreground",
};
const base = "inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap";

export async function EntryStatusBadge({ status }: { status: RegistrationStatus }) {
  const t = await getTranslations("entry.status");
  return <span className={cn(base, entryTone[status])}>{t(status)}</span>;
}

export async function PaymentBadge({ status }: { status: (typeof PAYMENT_STATUSES)[number] }) {
  const t = await getTranslations("entry.payment");
  return <span className={cn(base, payTone[status])}>{t(status)}</span>;
}
