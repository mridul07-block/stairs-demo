import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

/**
 * Opens a database client. `prepare: false` because the hosted address is Supabase's transaction
 * pooler, which does not keep prepared statements between queries.
 */
export function createDb(url: string, options: { max?: number; idleTimeoutSeconds?: number } = {}) {
  const client = postgres(url, {
    prepare: false,
    max: options.max ?? 10,
    idle_timeout: options.idleTimeoutSeconds,
  });
  return { db: drizzle(client, { schema }), close: () => client.end() };
}

export type Db = ReturnType<typeof createDb>['db'];
/** The handle inside `db.transaction(async (tx) => ...)`; services pass it down. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
