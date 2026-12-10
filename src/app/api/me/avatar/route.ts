import { eq } from "drizzle-orm";
import { createDb } from "@/db";
import { users } from "@/db/schema";
import { createAuth, type AuthEnv } from "@/lib/auth";
import { getEnv } from "@/lib/env";
import { MAX_IMAGE_BYTES, sniffImage } from "@/lib/images";

export async function POST(request: Request) {
  const env = (await getEnv()) as AuthEnv;
  const session = await createAuth(env).api.getSession({ headers: request.headers });
  if (!session) return Response.json({ code: "UNAUTHORIZED" }, { status: 401 });

  const declared = Number(request.headers.get("content-length") ?? "0");
  if (declared > MAX_IMAGE_BYTES + 64 * 1024) return Response.json({ code: "FILE_TOO_LARGE" }, { status: 413 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("avatar");
  if (!(file instanceof File)) return Response.json({ code: "NO_FILE" }, { status: 400 });
  if (file.size > MAX_IMAGE_BYTES) return Response.json({ code: "FILE_TOO_LARGE" }, { status: 413 });

  const bytes = new Uint8Array(await file.arrayBuffer());
  const image = sniffImage(bytes);
  if (!image) return Response.json({ code: "NOT_AN_IMAGE" }, { status: 415 });

  const userId = session.user.id;
  const key = `avatars/${userId}/${crypto.randomUUID()}.${image.ext}`;
  await env.MEDIA.put(key, bytes, {
    httpMetadata: { contentType: image.type, cacheControl: "public, max-age=31536000, immutable" },
  });

  const db = createDb(env.DB);
  const previous = await db.select({ image: users.image }).from(users).where(eq(users.id, userId)).get();
  const url = `${env.MEDIA_PUBLIC_URL.replace(/\/$/, "")}/${key}`;
  await db.update(users).set({ image: url }).where(eq(users.id, userId));

  const prevKey = previous?.image?.match(/(avatars\/[^?#]+)$/)?.[1];
  if (prevKey && prevKey.startsWith(`avatars/${userId}/`)) await env.MEDIA.delete(prevKey);

  return Response.json({ url });
}
