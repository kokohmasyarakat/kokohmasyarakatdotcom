import "server-only";
import type { Db } from "@/db";
import { auditLog } from "@/db/schema";

/**
 * An audit_log insert to run in the same db.batch() as the change it records, so the record and
 * the change succeed or fail together. `before` and `after` hold the changed row, never secrets.
 */
export function auditEntry(
  db: Db,
  entry: { actorUserId: string; action: string; entityType: string; entityId: string; before?: unknown; after?: unknown },
) {
  return db.insert(auditLog).values({ ...entry, before: entry.before ?? null, after: entry.after ?? null });
}
