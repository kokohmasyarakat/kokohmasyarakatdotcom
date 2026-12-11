import { OG_CONTENT_TYPE, OG_SIZE } from "@/lib/og";
import { seriesOg } from "@/lib/og-pages";

// Link preview image for this page; drawn on request and cached (see src/lib/og.tsx).
export const dynamic = "force-dynamic";
export const alt = "Seri turnamen Kokoh Masyarakat: jumlah turnamen, pemain dan pemimpin klasemen";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  return seriesOg((await params).slug);
}
