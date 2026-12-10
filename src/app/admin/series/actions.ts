"use server";

import { and, eq, ne } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { series } from "@/db/schema";
import { auditEntry } from "@/lib/audit";
import { formValues, parseSeriesForm, toFieldErrors, type FormState } from "@/lib/domain/forms";
import { getDb } from "@/lib/queries";
import { requireAdmin } from "@/lib/session";

/** Creates (no id) or updates a series. Admin only; input validated on the server. */
export async function saveSeries(id: string | null, _prev: FormState, fd: FormData): Promise<FormState> {
  const { user } = await requireAdmin();
  const values = formValues(fd);
  const parsed = parseSeriesForm(fd);
  if (!parsed.success) return { ok: false, errors: toFieldErrors(parsed.error), values };
  const input = parsed.data;
  const db = await getDb();

  const clash = await db
    .select({ id: series.id })
    .from(series)
    .where(id ? and(eq(series.slug, input.slug), ne(series.id, id)) : eq(series.slug, input.slug))
    .get();
  if (clash) return { ok: false, errors: { slug: "slugTaken" }, values };

  if (!id) {
    const newId = crypto.randomUUID();
    await db.batch([
      db.insert(series).values({ id: newId, ...input }),
      auditEntry(db, { actorUserId: user.id, action: "series.created", entityType: "series", entityId: newId, after: input }),
    ]);
    revalidatePath("/admin/series");
    redirect(`/admin/series/${newId}?created=1`);
  }

  const before = await db.select().from(series).where(eq(series.id, id)).get();
  if (!before) return { ok: false, errors: { form: "generic" }, values };
  await db.batch([
    db.update(series).set(input).where(eq(series.id, id)),
    auditEntry(db, { actorUserId: user.id, action: "series.updated", entityType: "series", entityId: id, before, after: input }),
  ]);
  revalidatePath(`/series/${input.slug}`);
  revalidatePath("/admin/series");
  return { ok: true, errors: {} };
}
