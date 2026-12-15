import { eq } from "drizzle-orm";
import { createDb } from "@/db";
import { sponsors } from "@/db/schema";
import { adminContext } from "@/lib/admin-route";
import { auditEntry } from "@/lib/audit";
import { MAX_IMAGE_BYTES, sniffImage } from "@/lib/images";

const keyOf = (url: string | null | undefined, id: string) => {
  const key = url?.match(/(sponsors\/[^?#]+)$/)?.[1];
  return key?.startsWith(`sponsors/${id}/`) ? key : null;
};

/** Uploads a sponsor logo to R2 (admin only). Bytes are checked, not the declared type. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await adminContext(request);
  if ("error" in ctx) return ctx.error;
  const { env, userId } = ctx;
  const { id } = await params;
  if (Number(request.headers.get("content-length") ?? "0") > MAX_IMAGE_BYTES + 64 * 1024)
    return Response.json({ code: "FILE_TOO_LARGE" }, { status: 413 });

  const db = createDb(env.DB);
  const s = await db.select({ logoUrl: sponsors.logoUrl }).from(sponsors).where(eq(sponsors.id, id)).get();
  if (!s) return Response.json({ code: "NOT_FOUND" }, { status: 404 });

  const file = (await request.formData().catch(() => null))?.get("cover");
  if (!(file instanceof File)) return Response.json({ code: "NO_FILE" }, { status: 400 });
  if (file.size > MAX_IMAGE_BYTES) return Response.json({ code: "FILE_TOO_LARGE" }, { status: 413 });
  const bytes = new Uint8Array(await file.arrayBuffer());
  const image = sniffImage(bytes);
  if (!image) return Response.json({ code: "NOT_AN_IMAGE" }, { status: 415 });

  const key = `sponsors/${id}/${crypto.randomUUID()}.${image.ext}`;
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: image.type, cacheControl: "public, max-age=31536000, immutable" } });
  const url = `${env.MEDIA_PUBLIC_URL.replace(/\/$/, "")}/${key}`;
  await db.batch([
    db.update(sponsors).set({ logoUrl: url }).where(eq(sponsors.id, id)),
    auditEntry(db, { actorUserId: userId, action: "sponsor.logo.updated", entityType: "sponsor", entityId: id, before: { logoUrl: s.logoUrl }, after: { logoUrl: url } }),
  ]);
  const old = keyOf(s.logoUrl, id);
  if (old) await env.MEDIA.delete(old);
  return Response.json({ url });
}

/** Removes the logo. */
export async function DELETE(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await adminContext(request);
  if ("error" in ctx) return ctx.error;
  const { env, userId } = ctx;
  const { id } = await params;
  const db = createDb(env.DB);
  const s = await db.select({ logoUrl: sponsors.logoUrl }).from(sponsors).where(eq(sponsors.id, id)).get();
  if (!s) return Response.json({ code: "NOT_FOUND" }, { status: 404 });
  await db.batch([
    db.update(sponsors).set({ logoUrl: null }).where(eq(sponsors.id, id)),
    auditEntry(db, { actorUserId: userId, action: "sponsor.logo.removed", entityType: "sponsor", entityId: id, before: { logoUrl: s.logoUrl } }),
  ]);
  const old = keyOf(s.logoUrl, id);
  if (old) await env.MEDIA.delete(old);
  return new Response(null, { status: 204 });
}
