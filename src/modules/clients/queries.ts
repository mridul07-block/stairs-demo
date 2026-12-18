import 'server-only';
import { and, asc, eq, ilike, sql } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { client } from '@/db/schema';

export interface ClientHit {
  id: string;
  fullName: string;
  need: string | null;
}

/**
 * Clients whose name contains what was typed, names that start with it first. A client may book
 * at any branch, so the search covers them all; `needFor` says which branches' clients also come
 * with their "what they came for" line. For everyone else only the name is given.
 */
export async function findClients(
  db: Db | Tx,
  input: {
    query: string;
    branchId?: string;
    limit?: number;
    needFor?: (branchId: string) => boolean;
  },
): Promise<ClientHit[]> {
  const typed = input.query.trim().replace(/[%_\\]/g, '');
  if (typed.length < 2) return [];
  const rows = await db
    .select({
      id: client.id,
      fullName: client.fullName,
      need: client.need,
      homeBranchId: client.homeBranchId,
    })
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
  const needFor = input.needFor;
  return rows.map((row) => ({
    id: row.id,
    fullName: row.fullName,
    need: !needFor || needFor(row.homeBranchId) ? row.need : null,
  }));
}
