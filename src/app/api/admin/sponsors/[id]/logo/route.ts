import { eq } from "drizzle-orm";
import { createDb } from "@/db";
import { sponsors } from "@/db/schema";
import { adminContext } from "@/lib/admin-route";
import { auditEntry } from "@/lib/audit";
import { MAX_IMAGE_BYTES } from "@/lib/images";
import { sponsorLogoKey, storeSponsorLogo } from "@/lib/sponsor-logo";

/** Uploads a sponsor logo to R2 (admin only). Bytes are checked, not the declared type. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await adminContext(request);
  if ("error" in ctx) return ctx.error;
  const { env, userId } = ctx;
  const { id } = await params;
  if (Number(request.headers.get("content-length") ?? "0") > MAX_IMAGE_BYTES + 64 * 1024)
    return Response.json({ code: "FILE_TOO_LARGE" }, { status: 413 });

  const db = createDb(env.DB);
  const s = await db.select({ id: sponsors.id }).from(sponsors).where(eq(sponsors.id, id)).get();
  if (!s) return Response.json({ code: "NOT_FOUND" }, { status: 404 });

  const file = (await request.formData().catch(() => null))?.get("cover");
  if (!(file instanceof File)) return Response.json({ code: "NO_FILE" }, { status: 400 });
  const r = await storeSponsorLogo(env, db, id, file, userId);
  if ("error" in r) return Response.json({ code: r.error }, { status: r.error === "FILE_TOO_LARGE" ? 413 : 415 });
  return Response.json({ url: r.url });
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
  const old = sponsorLogoKey(s.logoUrl, id);
  if (old) await env.MEDIA.delete(old);
  return new Response(null, { status: 204 });
}
