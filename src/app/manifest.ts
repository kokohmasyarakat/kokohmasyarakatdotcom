import type { MetadataRoute } from "next";
import { BRAND_COLOR, SITE_NAME } from "@/lib/seo";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_NAME,
    short_name: SITE_NAME,
    description: "Seri turnamen Kokoh Masyarakat: jadwal, pendaftaran, hasil dan klasemen.",
    start_url: "/",
    display: "standalone",
    lang: "id",
    background_color: "#f5f5f4",
    theme_color: BRAND_COLOR,
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
