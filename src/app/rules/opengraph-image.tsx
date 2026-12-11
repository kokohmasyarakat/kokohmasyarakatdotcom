import { OG_CONTENT_TYPE, OG_SIZE } from "@/lib/og";
import { staticPageOg } from "@/lib/og-pages";

// Link preview image for this page; drawn on request and cached (see src/lib/og.tsx).
export const dynamic = "force-dynamic";
export const alt = "Peraturan umum turnamen Kokoh Masyarakat";
export const size = OG_SIZE;
export const contentType = OG_CONTENT_TYPE;

export default function Image() {
  return staticPageOg("rules");
}
