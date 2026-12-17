import { getTranslations } from "next-intl/server";
import type { TournamentStatus } from "@/lib/domain/tournament-status";
import { cn } from "@/lib/utils";

const tone: Record<TournamentStatus, string> = {
  draft: "bg-white/10 text-muted-foreground",
  published: "bg-sky-400/15 text-sky-300",
  registration_open: "bg-green-400/15 text-green-300 ring-1 ring-green-400/40",
  registration_closed: "bg-amber-400/15 text-amber-300",
  in_progress: "bg-brand text-white",
  completed: "bg-white/90 text-arena",
  cancelled: "bg-red-500/15 text-red-300 line-through",
};

export async function StatusBadge({ status, className }: { status: TournamentStatus; className?: string }) {
  const t = await getTranslations("tournament.status");
  return (
    <span className={cn("inline-flex items-center rounded-sm px-2 py-0.5 font-cond text-xs font-bold uppercase tracking-wider", tone[status], className)}>
      {t(status)}
    </span>
  );
}
