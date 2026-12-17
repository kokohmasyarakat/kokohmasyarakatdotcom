import "server-only";
import { eq } from "drizzle-orm";
import type { createDb } from "@/db";
import { sponsors } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { MAX_IMAGE_BYTES, sniffImage } from "@/lib/images";

type Db = ReturnType<typeof createDb>;
export type LogoError = "FILE_TOO_LARGE" | "NOT_AN_IMAGE";

/** The R2 key of a logo this sponsor owns, or null for anything else. */
export const sponsorLogoKey = (url: string | null | undefined, id: string) => {
  const key = url?.match(/(sponsors\/[^?#]+)$/)?.[1];
  return key?.startsWith(`sponsors/${id}/`) ? key : null;
};

/**
 * Stores a sponsor logo in R2 and points the sponsor at it, removing the old file. The bytes are
 * checked, not the declared type. Used by the sponsor form (logo chosen while creating) and the
 * upload button on the edit page.
 */
export async function storeSponsorLogo(env: CloudflareEnv, db: Db, id: string, file: File, actorUserId: string): Promise<{ url: string } | { error: LogoError }> {
  if (file.size > MAX_IMAGE_BYTES) return { error: "FILE_TOO_LARGE" };
  const bytes = new Uint8Array(await file.arrayBuffer());
  const image = sniffImage(bytes);
  if (!image) return { error: "NOT_AN_IMAGE" };
  const before = await db.select({ logoUrl: sponsors.logoUrl }).from(sponsors).where(eq(sponsors.id, id)).get();
  const key = `sponsors/${id}/${crypto.randomUUID()}.${image.ext}`;
  await env.MEDIA.put(key, bytes, { httpMetadata: { contentType: image.type, cacheControl: "public, max-age=31536000, immutable" } });
  const url = `${env.MEDIA_PUBLIC_URL.replace(/\/$/, "")}/${key}`;
  await db.batch([
    db.update(sponsors).set({ logoUrl: url }).where(eq(sponsors.id, id)),
    auditEntry(db, { actorUserId, action: "sponsor.logo.updated", entityType: "sponsor", entityId: id, before: { logoUrl: before?.logoUrl ?? null }, after: { logoUrl: url } }),
  ]);
  const old = sponsorLogoKey(before?.logoUrl, id);
  if (old) await env.MEDIA.delete(old);
  return { url };
}
