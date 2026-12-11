import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { cn } from "@/lib/utils";

export const playerHref = (displayName: string) => `/players/${encodeURIComponent(displayName)}`;

/** A player's name linking to their public page; anonymised players show as "Former player", unlinked. */
export async function PlayerLink({ displayName, deleted, className }: { displayName: string; deleted?: boolean; className?: string }) {
  if (deleted) return <span className={cn("text-muted-foreground", className)}>{(await getTranslations("player"))("former")}</span>;
  return (
    <Link href={playerHref(displayName)} className={cn("font-medium hover:underline", className)}>
      {displayName}
    </Link>
  );
}

export function Avatar({ image, name, size = 28 }: { image: string | null; name: string; size?: number }) {
  return image ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={image} alt="" width={size} height={size} style={{ width: size, height: size }} className="shrink-0 rounded-full object-cover" />
  ) : (
    <span aria-hidden style={{ width: size, height: size }} className="flex shrink-0 items-center justify-center rounded-full bg-muted text-xs font-bold">
      {name.slice(0, 1).toUpperCase()}
    </span>
  );
}
