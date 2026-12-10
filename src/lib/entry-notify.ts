import "server-only";
import { and, eq, inArray, lt } from "drizzle-orm";
import type { Db } from "@/db";
import { registrations, tournaments, users } from "@/db/schema";
import { entryMessage, type EntryEmailKind, type TournamentRef } from "@/lib/email/templates";
import { sendEmail } from "@/lib/email/send";
import type { AppEnv } from "@/lib/env";
import { formatDateTime, formatIdr } from "@/lib/format";

export function tournamentRef(env: Pick<AppEnv, "AUTH_URL">, t: { name: string; slug: string; startsAt: Date }): TournamentRef {
  return {
    name: t.name,
    when: { id: formatDateTime(t.startsAt, "id"), en: formatDateTime(t.startsAt, "en") },
    url: `${env.AUTH_URL.replace(/\/$/, "")}/tournaments/${t.slug}`,
  };
}

/** Emails the player of each entry about its new state. Missing or anonymised players are skipped. */
export async function notifyEntries(env: AppEnv, db: Db, items: { entryId: string; kind: EntryEmailKind }[]) {
  if (items.length === 0) return;
  const rows = await db
    .select({
      id: registrations.id,
      email: users.email,
      deletedAt: users.deletedAt,
      paymentStatus: registrations.paymentStatus,
      waitlistPosition: registrations.waitlistPosition,
      tournamentId: registrations.tournamentId,
      name: tournaments.name,
      slug: tournaments.slug,
      startsAt: tournaments.startsAt,
      fee: tournaments.entryFeeAmount,
      feeNotes: tournaments.entryFeeNotes,
    })
    .from(registrations)
    .innerJoin(users, eq(users.id, registrations.userId))
    .innerJoin(tournaments, eq(tournaments.id, registrations.tournamentId))
    .where(inArray(registrations.id, items.map((i) => i.entryId)));

  await Promise.all(
    items.map(async ({ entryId, kind }) => {
      const r = rows.find((x) => x.id === entryId);
      if (!r || r.deletedAt || r.email.endsWith(".invalid")) return;
      const position =
        kind === "waitlisted" && r.waitlistPosition !== null
          ? ((await db.$count(registrations, sqlWaitlistAhead(r.tournamentId, r.waitlistPosition))) + 1)
          : null;
      const payment = r.fee && r.paymentStatus === "unpaid" ? { amount: formatIdr(r.fee), notes: r.feeNotes } : null;
      await sendEmail(env, entryMessage(r.email, kind, tournamentRef(env, r), { position, payment }));
    }),
  );
}

const sqlWaitlistAhead = (tournamentId: string, position: number) =>
  and(eq(registrations.tournamentId, tournamentId), eq(registrations.status, "waitlisted"), lt(registrations.waitlistPosition, position));
