import 'server-only';
import { and, asc, eq, gte, inArray, sql } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { clientPackage, creditEntry, service } from '@/db/schema';

/** Reads about what clients have bought and what is left of it. */

export interface WalletLine {
  serviceId: string;
  name: string;
  kind: string;
  unit: string;
  bookable: boolean;
  left: number;
  total: number;
}

export interface WalletPackage {
  id: string;
  name: string;
  startsOn: string;
  expiresOn: string;
  pricePaise: number;
  lines: WalletLine[];
}

/**
 * The packages a client can still use on `day`, soonest to expire first, each with what is left
 * of every service in it. "Total" is what was sold plus anything added by hand.
 */
export async function walletsOf(
  db: Db | Tx,
  clientIds: readonly string[],
  day: string,
): Promise<Map<string, WalletPackage[]>> {
  const found = new Map<string, WalletPackage[]>();
  if (clientIds.length === 0) return found;
  const packages = await db
    .select({
      id: clientPackage.id,
      clientId: clientPackage.clientId,
      name: clientPackage.name,
      startsOn: clientPackage.startsOn,
      expiresOn: clientPackage.expiresOn,
      pricePaise: clientPackage.pricePaise,
    })
    .from(clientPackage)
    .where(and(inArray(clientPackage.clientId, [...clientIds]), gte(clientPackage.expiresOn, day)))
    .orderBy(asc(clientPackage.expiresOn));
  if (packages.length === 0) return found;
  const lines = await db
    .select({
      clientPackageId: creditEntry.clientPackageId,
      serviceId: creditEntry.serviceId,
      name: service.name,
      kind: service.kind,
      unit: service.unit,
      bookable: service.bookable,
      sortOrder: service.sortOrder,
      left: sql<number>`sum(${creditEntry.delta})::int`,
      total: sql<number>`sum(case when ${creditEntry.kind} in ('grant', 'adjust') then ${creditEntry.delta} else 0 end)::int`,
    })
    .from(creditEntry)
    .innerJoin(service, eq(service.id, creditEntry.serviceId))
    .where(
      inArray(
        creditEntry.clientPackageId,
        packages.map((item) => item.id),
      ),
    )
    .groupBy(
      creditEntry.clientPackageId,
      creditEntry.serviceId,
      service.name,
      service.kind,
      service.unit,
      service.bookable,
      service.sortOrder,
    )
    .orderBy(asc(service.sortOrder));
  for (const item of packages) {
    const { clientId, ...rest } = item;
    found.set(clientId, [
      ...(found.get(clientId) ?? []),
      { ...rest, lines: lines.filter((line) => line.clientPackageId === item.id) },
    ]);
  }
  return found;
}

export async function walletOf(
  db: Db | Tx,
  clientId: string,
  day: string,
): Promise<WalletPackage[]> {
  return (await walletsOf(db, [clientId], day)).get(clientId) ?? [];
}
