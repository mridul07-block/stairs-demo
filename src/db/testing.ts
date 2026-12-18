import { inArray, sql } from 'drizzle-orm';
import { createDb, type Db } from './client';
import {
  appointment,
  auditEvent,
  client,
  clientPackage,
  creditEntry,
  fee,
  payment,
} from './schema';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * A connection for tests that need a real database (`pnpm test:db`). Only ever the database on
 * this PC: with any other address it returns null and those tests are skipped.
 */
export function localTestDb(): { db: Db; close: () => Promise<void> } | null {
  const url = process.env.DATABASE_URL;
  if (!url || !LOCAL_HOSTS.has(new URL(url).hostname)) return null;
  return createDb(url, { max: 1 });
}

/**
 * Removes everything a test created for its own clients. Visits and credit lines normally cannot
 * be deleted, so the rules are switched off for this one transaction. Tests only.
 */
export async function removeTestClients(db: Db, clientIds: string[]): Promise<void> {
  if (clientIds.length === 0) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    const visits = await tx
      .select({ id: appointment.id })
      .from(appointment)
      .where(inArray(appointment.clientId, clientIds));
    const visitIds = visits.map((row) => row.id);
    const packages = await tx
      .select({ id: clientPackage.id })
      .from(clientPackage)
      .where(inArray(clientPackage.clientId, clientIds));
    const packageIds = packages.map((row) => row.id);
    await tx.delete(payment).where(inArray(payment.clientId, clientIds));
    await tx.delete(fee).where(inArray(fee.clientId, clientIds));
    if (packageIds.length > 0) {
      await tx.delete(creditEntry).where(inArray(creditEntry.clientPackageId, packageIds));
    }
    const entityIds = [...visitIds, ...packageIds, ...clientIds];
    await tx.delete(auditEvent).where(inArray(auditEvent.entityId, entityIds));
    if (visitIds.length > 0) await tx.delete(appointment).where(inArray(appointment.id, visitIds));
    if (packageIds.length > 0) {
      await tx.delete(clientPackage).where(inArray(clientPackage.id, packageIds));
    }
    await tx.delete(client).where(inArray(client.id, clientIds));
  });
}
