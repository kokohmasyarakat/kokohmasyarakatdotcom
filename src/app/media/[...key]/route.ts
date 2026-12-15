import { getEnv } from "@/lib/env";

// Serves R2 objects when MEDIA_PUBLIC_URL is "/media" (local and preview). Production uses the
// bucket's own custom domain (media.kokohmasyarakat.com) and never reaches this route.
export async function GET(_request: Request, { params }: { params: Promise<{ key: string[] }> }) {
  const { key } = await params;
  const path = key.join("/");
  if (!/^(avatars|covers|sponsors)\/[A-Za-z0-9/_.-]+$/.test(path) || path.includes("..")) {
    return new Response("Not found", { status: 404 });
  }
  const env = await getEnv();
  const object = await env.MEDIA.get(path);
  if (!object) return new Response("Not found", { status: 404 });
  const headers = new Headers();
  object.writeHttpMetadata(headers);
  headers.set("etag", object.httpEtag);
  headers.set("X-Content-Type-Options", "nosniff");
  return new Response(object.body, { headers });
}
