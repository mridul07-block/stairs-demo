import 'server-only';
import { serverEnv } from '@/lib/env';
import { createDb, type Db } from './client';

export type { Db, Tx } from './client';
export { PG, pgCode } from './errors';

/**
 * The app's database client: one connection per server instance, closed when idle so a frozen
 * serverless instance holds none. Because there is only one connection, code inside a
 * transaction must use the `tx` it was given and never call `appDb()` again: that second query
 * would wait for the transaction, and the transaction for it.
 */
let client: Db | undefined;

/** Settings are read on their own connection, so a read never waits on an open transaction. */
let settingsClient: Db | undefined;

function connect(): Db {
  const url = serverEnv().DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set, so the database cannot be reached.');
  return createDb(url, { max: 1, idleTimeoutSeconds: 20 }).db;
}

export function appDb(): Db {
  client ??= connect();
  return client;
}

export function settingsDb(): Db {
  settingsClient ??= connect();
  return settingsClient;
}
