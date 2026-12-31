import { liveVersion } from "@/lib/live-view";
import { getDb } from "@/lib/queries";

/** Tells an open live page whether anything changed: 204 when `v` is still the version, else the new one. */
export async function GET(request: Request, { params }: RouteContext<"/api/live/[slug]">) {
  const version = await liveVersion(await getDb(), (await params).slug);
  const headers = { "cache-control": "no-store" };
  if (version === null) return new Response(null, { status: 404, headers });
  if (new URL(request.url).searchParams.get("v") === String(version)) return new Response(null, { status: 204, headers });
  return Response.json({ version }, { headers });
}
