import { getTranslations } from "next-intl/server";
import type { TournamentStatus } from "@/lib/domain/tournament-status";
import { cn } from "@/lib/utils";

const tone: Record<TournamentStatus, string> = {
  draft: "bg-stone-200 text-stone-700",
  published: "bg-sky-100 text-sky-800",
  registration_open: "bg-green-100 text-green-800",
  registration_closed: "bg-amber-100 text-amber-800",
  in_progress: "bg-violet-100 text-violet-800",
  completed: "bg-stone-800 text-white",
  cancelled: "bg-red-100 text-red-800 line-through",
};

export async function StatusBadge({ status, className }: { status: TournamentStatus; className?: string }) {
  const t = await getTranslations("tournament.status");
  return (
    <span className={cn("inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold", tone[status], className)}>
      {t(status)}
    </span>
  );
}
