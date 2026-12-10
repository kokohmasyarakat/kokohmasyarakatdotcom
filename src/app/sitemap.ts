import type { MetadataRoute } from "next";

// Phase 2 adds every published tournament and series.
export default function sitemap(): MetadataRoute.Sitemap {
  const base = "https://kokohmasyarakat.com";
  return ["", "/about", "/rules", "/privacy", "/terms"].map((path) => ({ url: `${base}${path}` }));
}
