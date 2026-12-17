import { createDb } from "@/db";
import { adminContext } from "@/lib/admin-route";
import { auditEntry } from "@/lib/audit";
import { jsonDownload, personalData } from "@/lib/data-export";

/** An admin download of one person's data (for an access request); every download is audited. */
export async function GET(request: Request, { params }: RouteContext<"/api/admin/users/[id]/export">) {
  const ctx = await adminContext(request);
  if ("error" in ctx) return ctx.error;
  const { id } = await params;
  const data = await personalData(ctx.env.DB, id);
  if (!data) return Response.json({ code: "NOT_FOUND" }, { status: 404 });
  const db = createDb(ctx.env.DB);
  await db.batch([auditEntry(db, { actorUserId: ctx.userId, action: "user.data_exported", entityType: "user", entityId: id, after: { pageViews: data.pageViews.length, consents: data.consents.length } })]);
  return jsonDownload(data, `user-${id}.json`);
}
