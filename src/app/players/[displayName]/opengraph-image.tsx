import { OG_CONTENT_TYPE, OG_SIZE } from "@/lib/og";
import { playerOg } from "@/lib/og-pages";

// Link preview image for this page; drawn on request and cached (see src/lib/og.tsx).
export const dynamic = "force-dynamic";
export const alt = "Pemain Kokoh Masyarakat: turnamen, juara, finis terbaik dan poin";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ displayName: string }> }) {
  return playerOg(decodeURIComponent((await params).displayName));
}
