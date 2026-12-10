import { defineCloudflareConfig } from "@opennextjs/cloudflare";

// Every page reads live data per request, so no incremental (ISR) cache is configured.
// Leaderboard caching is done by the app itself in Workers KV (phase 4).
export default defineCloudflareConfig({});
