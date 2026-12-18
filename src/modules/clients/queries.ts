import 'server-only';
import { and, asc, eq, ilike, sql } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { client } from '@/db/schema';

export interface ClientHit {
  id: string;
  fullName: string;
  need: string | null;
}

/** Clients whose name contains what was typed, names that start with it first. */
export async function findClients(
  db: Db | Tx,
  input: { query: string; branchId?: string; limit?: number },
): Promise<ClientHit[]> {
  const typed = input.query.trim().replace(/[%_\\]/g, '');
  if (typed.length < 2) return [];
  return db
    .select({ id: client.id, fullName: client.fullName, need: client.need })
    .from(client)
    .where(
      and(
        ilike(client.fullName, `%${typed}%`),
        input.branchId ? eq(client.homeBranchId, input.branchId) : undefined,
      ),
    )
    .orderBy(
      sql`case when lower(${client.fullName}) like ${`${typed.toLowerCase()}%`} then 0 else 1 end`,
      asc(client.fullName),
    )
    .limit(input.limit ?? 8);
}
