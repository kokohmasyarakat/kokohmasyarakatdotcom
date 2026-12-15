"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { sponsors } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { formValues, parseSponsorForm, toFieldErrors, type FormState } from "@/lib/domain/forms";
import { getEnv } from "@/lib/env";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

/** Creates (no id) or updates a sponsor. Admin only; input validated on the server. */
export async function saveSponsor(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const values = formValues(fd);
  const parsed = parseSponsorForm(fd);
  if (!parsed.success) return { ok: false, errors: toFieldErrors(parsed.error), values };
  const input = parsed.data;
  const db = await getDb();

  if (!id) {
    const newId = crypto.randomUUID();
    await db.batch([
      db.insert(sponsors).values({ id: newId, ...input }),
      auditEntry(db, { actorUserId: user.id, action: "sponsor.created", entityType: "sponsor", entityId: newId, after: input }),
    ]);
    revalidatePath("/");
    redirect(`/admin/sponsors/${newId}?created=1`);
  }

  const before = await db.select().from(sponsors).where(eq(sponsors.id, id)).get();
  if (!before) return { ok: false, errors: { form: "generic" }, values };
  await db.batch([
    db.update(sponsors).set(input).where(eq(sponsors.id, id)),
    auditEntry(db, { actorUserId: user.id, action: "sponsor.updated", entityType: "sponsor", entityId: id, before, after: input }),
  ]);
  revalidatePath("/");
  revalidatePath("/admin/sponsors");
  return { ok: true, errors: {} };
}

/** Deletes a sponsor and its logo file. */
export async function deleteSponsor(id: string) {
  const { user } = await requireAdmin();
  const db = await getDb();
  const before = await db.select().from(sponsors).where(eq(sponsors.id, id)).get();
  if (before) {
    await db.batch([
      db.delete(sponsors).where(eq(sponsors.id, id)),
      auditEntry(db, { actorUserId: user.id, action: "sponsor.deleted", entityType: "sponsor", entityId: id, before }),
    ]);
    const key = before.logoUrl?.match(/(sponsors\/[^?#]+)$/)?.[1];
    if (key?.startsWith(`sponsors/${id}/`)) await (await getEnv()).MEDIA.delete(key);
  }
  revalidatePath("/");
  redirect("/admin/sponsors");
}
