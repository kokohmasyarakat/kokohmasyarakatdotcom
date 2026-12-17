import { createDb } from "@/db";
import { adminContext } from "@/lib/admin-route";
import { audienceMembers, exportable, isAudienceKey } from "@/lib/analytics/audiences";
import { auditEntry } from "@/lib/audit";
import { toCsv } from "@/lib/domain/csv";

/**
 * CSV of an audience for an ad platform's customer list: only players whose newest consent
 * includes marketing. Every export is written to the audit log with its row count.
 */
export async function GET(request: Request, { params }: RouteContext<"/api/admin/audiences/[key]">) {
  const ctx = await adminContext(request);
  if ("error" in ctx) return ctx.error;
  const { key } = await params;
  if (!isAudienceKey(key)) return Response.json({ code: "NOT_FOUND" }, { status: 404 });
  const rows = exportable(await audienceMembers(ctx.env.DB, key, Date.now()));
  const db = createDb(ctx.env.DB);
  await db.batch([auditEntry(db, { actorUserId: ctx.userId, action: "audience.exported", entityType: "audience", entityId: key, after: { rows: rows.length } })]);
  const csv = toCsv([["email", "display_name"], ...rows.map((r) => [r.email, r.displayName])]);
  return new Response(csv, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="audience-${key}-${new Date().toISOString().slice(0, 10)}.csv"`, "cache-control": "no-store" },
  });
}
