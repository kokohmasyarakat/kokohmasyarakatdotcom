"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { contentPages } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { contentPath } from "@/lib/content";
import { formValues, parseContentForm, type FormState } from "@/lib/domain/forms";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

/** Creates (no id) or updates a content page or post. Admin only; validated on the server. */
export async function saveContentPage(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const values = formValues(fd);
  const parsed = parseContentForm(fd);
  if (!parsed.success) return { ok: false, errors: parsed.errors, values };
  const input = parsed.data;
  const db = await getDb();
  const clash = await db
    .select({ id: contentPages.id })
    .from(contentPages)
    .where(id ? and(eq(contentPages.slug, input.slug), ne(contentPages.id, id)) : eq(contentPages.slug, input.slug))
    .get();
  if (clash) return { ok: false, errors: { slug: "slugTaken" }, values };

  const before = id ? await db.select().from(contentPages).where(eq(contentPages.id, id)).get() : null;
  if (id && !before) return { ok: false, errors: { form: "generic" }, values };
  const publishedAt = input.status === "published" ? (before?.publishedAt ?? new Date()) : null;
  const newId = id ?? crypto.randomUUID();
  await db.batch([
    id ? db.update(contentPages).set({ ...input, publishedAt }).where(eq(contentPages.id, id)) : db.insert(contentPages).values({ id: newId, ...input, publishedAt }),
    auditEntry(db, { actorUserId: user.id, action: id ? "content.updated" : "content.created", entityType: "content_page", entityId: newId, before, after: input }),
  ]);
  revalidatePath(contentPath(input));
  if (before) revalidatePath(contentPath(before));
  revalidatePath("/admin/pages");
  if (!id) redirect(`/admin/pages/${newId}?created=1`);
  return { ok: true, errors: {} };
}

export async function deleteContentPage(id: string, confirmation: string): Promise<{ ok: false; error: "confirm" | "generic" }> {
  const { user } = await requireAdmin();
  if (!["DELETE", "HAPUS"].includes(confirmation.trim().toUpperCase())) return { ok: false, error: "confirm" };
  const db = await getDb();
  const before = await db.select().from(contentPages).where(eq(contentPages.id, id)).get();
  if (!before) return { ok: false, error: "generic" };
  await db.batch([db.delete(contentPages).where(eq(contentPages.id, id)), auditEntry(db, { actorUserId: user.id, action: "content.deleted", entityType: "content_page", entityId: id, before })]);
  revalidatePath(contentPath(before));
  redirect("/admin/pages");
}
