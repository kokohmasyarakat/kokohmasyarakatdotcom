import { getTranslations } from "next-intl/server";
import type { PAYMENT_STATUSES } from "@/db/schema";
import type { RegistrationStatus } from "@/lib/domain/registration-status";
import { cn } from "@/lib/utils";

const entryTone: Record<RegistrationStatus, string> = {
  pending: "bg-amber-100 text-amber-800",
  confirmed: "bg-green-100 text-green-800",
  waitlisted: "bg-sky-100 text-sky-800",
  withdrawn: "bg-stone-200 text-stone-600",
  rejected: "bg-red-100 text-red-800",
  no_show: "bg-stone-200 text-stone-600",
};
const payTone: Record<(typeof PAYMENT_STATUSES)[number], string> = {
  not_required: "bg-stone-100 text-stone-600",
  unpaid: "bg-red-50 text-red-700 ring-1 ring-red-200",
  paid: "bg-green-50 text-green-700 ring-1 ring-green-200",
  refunded: "bg-stone-100 text-stone-600",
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
