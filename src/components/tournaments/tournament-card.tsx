import { CalendarDays, MapPin, Swords, Users } from "lucide-react";
import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { formatDateTime, formatIdr, type Locale } from "@/lib/format";
import type { TournamentListItem } from "@/lib/queries";
import { StatusBadge } from "./status-badge";

export async function SpotsText({ confirmed, capacity }: { confirmed: number; capacity: number | null }) {
  const t = await getTranslations("tournament");
  return <>{capacity ? t("spots", { taken: confirmed, capacity }) : t("spotsUnlimited", { taken: confirmed })}</>;
}

export async function TournamentCard({ item, hideSeries }: { item: TournamentListItem; hideSeries?: boolean }) {
  const t = await getTranslations("tournament");
  const locale = (await getLocale()) as Locale;
  return (
    <article className="relative flex flex-col gap-3 rounded-[var(--radius-card)] border border-border bg-surface p-5 transition-shadow hover:shadow-md">
      <div className="flex flex-wrap items-center gap-2">
        <StatusBadge status={item.status} />
        {item.seriesName && !hideSeries && <span className="text-xs text-muted-foreground">{item.seriesName}</span>}
      </div>
      <h3 className="text-lg font-semibold leading-snug">
        <Link href={`/tournaments/${item.slug}`} className="after:absolute after:inset-0 hover:underline">
          {item.name}
        </Link>
      </h3>
      <ul className="space-y-1.5 text-sm text-muted-foreground">
        <li className="flex items-start gap-2">
          <CalendarDays aria-hidden className="mt-0.5 size-4 shrink-0" />
          {formatDateTime(item.startsAt, locale)}
        </li>
        <li className="flex items-start gap-2">
          <MapPin aria-hidden className="mt-0.5 size-4 shrink-0" />
          {item.isOnline ? t("online") : (item.venueName ?? t("venueTba"))}
        </li>
        {item.format && (
          <li className="flex items-start gap-2">
            <Swords aria-hidden className="mt-0.5 size-4 shrink-0" />
            <span className="font-medium text-foreground">{item.format}</span>
          </li>
        )}
        <li className="flex items-start gap-2">
          <Users aria-hidden className="mt-0.5 size-4 shrink-0" />
          <SpotsText confirmed={item.confirmed} capacity={item.capacity} />
          {" · "}
          {item.entryFeeAmount ? formatIdr(item.entryFeeAmount) : t("free")}
        </li>
      </ul>
    </article>
  );
}
