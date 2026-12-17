import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { tournaments } from "@/db/schema";
import { toCsv } from "@/lib/domain/csv";
import { toWibLocal } from "@/lib/domain/wib";
import { adminEntries, getDb } from "@/lib/queries";
import { getAuth } from "@/lib/session";
import { isAdmin } from "@/lib/master-admin";

/** CSV export of a tournament's entries (BRIEF 5.4). Admins only. */
export async function GET(_req: Request, ctx: RouteContext<"/api/admin/tournaments/[id]/entries">) {
  const session = await (await getAuth()).api.getSession({ headers: await headers() });
  if (!session) return new Response("Unauthorized", { status: 401 });
  if (!isAdmin(session.user)) return new Response("Forbidden", { status: 403 });
  const { id } = await ctx.params;
  const db = await getDb();
  const t = await db.select({ slug: tournaments.slug }).from(tournaments).where(eq(tournaments.id, id)).get();
  if (!t) return new Response("Not found", { status: 404 });
  const rows = await adminEntries(id);
  const wib = (d: Date | null) => (d ? toWibLocal(d).replace("T", " ") : "");
  const csv = toCsv([
    ["display_name", "full_name", "email", "phone", "city", "status", "waitlist_position", "payment", "seed", "checked_in_wib", "player_note", "admin_note", "registered_wib"],
    ...rows.map((r) => [
      r.displayName, r.name, r.email.endsWith(".invalid") ? "" : r.email, r.phone, r.city, r.status, r.waitlistPosition,
      r.paymentStatus, r.seed, wib(r.checkedInAt), r.playerNote, r.adminNote, wib(r.createdAt),
    ]),
  ]);
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${t.slug}-entries.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
