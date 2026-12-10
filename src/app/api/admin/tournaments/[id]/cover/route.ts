import { eq } from "drizzle-orm";
import { createDb } from "@/db";
import { tournaments } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { createAuth, type AuthEnv } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { MAX_IMAGE_BYTES, sniffImage } from "@/lib/images";

async function adminContext(request: Request) {
  const env = (await getEnv()) as AuthEnv;
  const session = await createAuth(env).api.getSession({ headers: request.headers });
  if (!session) return { error: Response.json({ code: "UNAUTHORIZED" }, { status: 401 }) } as const;
  if (session.user.role !== "admin") return { error: Response.json({ code: "FORBIDDEN" }, { status: 403 }) } as const;
  return { env, userId: session.user.id } as const;
}

const keyOf = (url: string | null | undefined, id: string) => {
  const key = url?.match(/(covers\/[^?#]+)$/)?.[1];
  return key?.startsWith(`covers/${id}/`) ? key : null;
};

/** Uploads a tournament cover image to R2 (admin only). Bytes are checked, not the declared type. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await adminContext(request);
  if ("error" in ctx) return ctx.error;
  const { env, userId } = ctx;
  const { id } = await params;
  if (Number(request.headers.get("content-length") ?? "0") > MAX_IMAGE_BYTES + 64 * 1024)
    return Response.json({ code: "FILE_TOO_LARGE" }, { status: 413 });

  const db = createDb(env.DB);
  const t = await db.select({ coverImageUrl: tournaments.coverImageUrl }).from(tournaments).where(eq(tournaments.id, id)).get();
  if (!t) return Response.json({ code: "NOT_FOUND" }, { status: 404 });

  const file = (await request.formData().catch(() => null))?.get("cover");
  if (!(file instanceof File)) return Response.json({ code: "NO_FILE" }, { status: 400 });
  if (file.size > MAX_IMAGE_BYTES) return Response.json({ code: "FILE_TOO_LARGE" }, { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const image = sniffImage(bytes);
  if (!image) return Response.json({ code: "NOT_AN_IMAGE" }, { status: 415 });

  const key = `covers/${id}/${crypto.randomUUID()}.${image.ext}`;
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: image.type, cacheControl: "public, max-age=31536000, immutable" } });
  const url = `${env.MEDIA_PUBLIC_URL.replace(/\/$/, "")}/${key}`;
  await db.batch([
    db.update(tournaments).set({ coverImageUrl: url }).where(eq(tournaments.id, id)),
    auditEntry(db, { actorUserId: userId, action: "tournament.cover.updated", entityType: "tournament", entityId: id, before: { coverImageUrl: t.coverImageUrl }, after: { coverImageUrl: url } }),
  ]);
  const old = keyOf(t.coverImageUrl, id);
  if (old) await env.MEDIA.delete(old);
  return Response.json({ url });
}

/** Removes the cover image. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await adminContext(request);
  if ("error" in ctx) return ctx.error;
  const { env, userId } = ctx;
  const { id } = await params;
  const db = createDb(env.DB);
  const t = await db.select({ coverImageUrl: tournaments.coverImageUrl }).from(tournaments).where(eq(tournaments.id, id)).get();
  if (!t) return Response.json({ code: "NOT_FOUND" }, { status: 404 });
  await db.batch([
    db.update(tournaments).set({ coverImageUrl: null }).where(eq(tournaments.id, id)),
    auditEntry(db, { actorUserId: userId, action: "tournament.cover.removed", entityType: "tournament", entityId: id, before: { coverImageUrl: t.coverImageUrl } }),
  ]);
  const old = keyOf(t.coverImageUrl, id);
  if (old) await env.MEDIA.delete(old);
  return new Response(null, { status: 204 });
}
