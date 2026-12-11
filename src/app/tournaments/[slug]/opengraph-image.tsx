import { OG_CONTENT_TYPE, OG_SIZE } from "@/lib/og";
import { tournamentOg } from "@/lib/og-pages";

// Link preview image for this page; drawn on request and cached (see src/lib/og.tsx).
export const dynamic = "force-dynamic";
export const alt = "Turnamen Kokoh Masyarakat: tanggal, lokasi, biaya dan tempat tersisa";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  return tournamentOg((await params).slug);
}
