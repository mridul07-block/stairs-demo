import 'server-only';
import { and, asc, eq, gte, inArray, lte, sql } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { clientPackage, creditEntry } from '@/db/schema';

/**
 * The credit ledger. This file is the only place that writes credit lines (project rule 7).
 * Sessions left is always the sum of the lines; nothing stores a balance.
 */

/** Sessions left for each service in each of these packages. Key: `${packageId} ${serviceId}`. */
export async function creditsLeft(
  db: Db | Tx,
  clientPackageIds: readonly string[],
): Promise<Map<string, number>> {
  if (clientPackageIds.length === 0) return new Map();
  const rows = await db
    .select({
      clientPackageId: creditEntry.clientPackageId,
      serviceId: creditEntry.serviceId,
      left: sql<number>`sum(${creditEntry.delta})::int`,
    })
    .from(creditEntry)
    .where(inArray(creditEntry.clientPackageId, [...clientPackageIds]))
    .groupBy(creditEntry.clientPackageId, creditEntry.serviceId);
  return new Map(rows.map((row) => [`${row.clientPackageId} ${row.serviceId}`, row.left]));
}

/**
 * The package to book this service against on this day: one that is valid on the day and still
 * has a session of that service, the one that expires soonest first. The client's packages are
 * locked until the transaction ends, so two bookings can never take the same last session.
 */
export async function lockPackageFor(
  tx: Tx,
  input: { clientId: string; serviceId: string; day: string },
): Promise<string | null> {
  const candidates = await tx
    .select({ id: clientPackage.id })
    .from(clientPackage)
    .where(
      and(
        eq(clientPackage.clientId, input.clientId),
        lte(clientPackage.startsOn, input.day),
        gte(clientPackage.expiresOn, input.day),
      ),
    )
    .orderBy(asc(clientPackage.expiresOn), asc(clientPackage.id))
    // "No key update": strong enough to queue two bookings, and it lets a cancellation add its
    // line to the same package without waiting on us.
    .for('no key update');
  const left = await creditsLeft(
    tx,
    candidates.map((item) => item.id),
  );
  return (
    candidates.find((item) => (left.get(`${item.id} ${input.serviceId}`) ?? 0) > 0)?.id ?? null
  );
}

/** A sale: one line per service in the package. */
export async function grantCredits(
  tx: Tx,
  input: {
    clientPackageId: string;
    lines: readonly { serviceId: string; quantity: number }[];
    actorStaffId: string | null;
  },
): Promise<void> {
  await tx.insert(creditEntry).values(
    input.lines.map((line) => ({
      clientPackageId: input.clientPackageId,
      serviceId: line.serviceId,
      kind: 'grant' as const,
      delta: line.quantity,
      actorStaffId: input.actorStaffId,
    })),
  );
}

interface VisitCredit {
  clientPackageId: string;
  serviceId: string;
  appointmentId: string;
  actorStaffId: string | null;
}

/** A booking keeps one session aside. The database refuses a second hold for the same visit. */
export async function holdCredit(tx: Tx, input: VisitCredit): Promise<void> {
  await tx.insert(creditEntry).values({ ...input, kind: 'hold', delta: -1 });
}

/** The visit happened, or was missed under the no-show rule: the held session is spent. */
export async function spendCredit(tx: Tx, input: VisitCredit): Promise<void> {
  await tx.insert(creditEntry).values({ ...input, kind: 'use', delta: 0 });
}

/** The visit was cancelled: the held session comes back. `reason` is kept for a waiver. */
export async function releaseCredit(
  tx: Tx,
  input: VisitCredit & { reason?: string },
): Promise<void> {
  await tx.insert(creditEntry).values({ ...input, kind: 'release', delta: 1 });
}

/** A manager adds or removes sessions by hand, with a reason. */
export async function adjustCredits(
  tx: Tx,
  input: {
    clientPackageId: string;
    serviceId: string;
    delta: number;
    reason: string;
    actorStaffId: string;
  },
): Promise<void> {
  await tx.insert(creditEntry).values({ ...input, kind: 'adjust' });
}
