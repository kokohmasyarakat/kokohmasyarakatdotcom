import { getCloudflareContext } from "@opennextjs/cloudflare";
import { getSetting } from "@/lib/settings";

/** Public pixel ids, fetched by the browser only after marketing consent. Ids are public by nature. */
export async function GET() {
  const { env } = await getCloudflareContext({ async: true });
  const t = await getSetting(env.DB, "tracking");
  return Response.json(t, { headers: { "cache-control": "public, max-age=300" } });
}
