import { drizzle } from 'drizzle-orm/postgres-js';
import postgres from 'postgres';
import * as schema from './schema';

const THIS_MACHINE = new Set(['localhost', '127.0.0.1', '::1', '[::1]']);

/**
 * How every database client is opened. The hosted address is Supabase's shared pooler, which
 * lends one real connection out for one question at a time:
 *
 * - `prepare: false`: the pooler does not keep prepared statements between questions.
 * - `ssl: 'require'` for any address that is not this machine, so the password and the data are
 *   not sent in the clear. An address that sets `sslmode` itself is left alone.
 */
export function clientOptions(
  url: string,
  options: { max?: number; idleTimeoutSeconds?: number } = {},
): postgres.Options<Record<string, never>> {
  const address = new URL(url);
  const ownChoice = address.searchParams.has('sslmode') || address.searchParams.has('ssl');
  return {
    prepare: false,
    max: options.max ?? 10,
    idle_timeout: options.idleTimeoutSeconds,
    ...(ownChoice || THIS_MACHINE.has(address.hostname) ? {} : { ssl: 'require' as const }),
  };
}

/**
 * The library's own per-question hook, called as a question is written to the connection.
 * Answering false tells it the connection is full, so the next question waits for this one's
 * answer. The hook is not in the library's types; the library reads it in `execute`.
 */
const ONE_AT_A_TIME = { onexecute: () => false };

/**
 * Makes a client that never sends a second question before the first is answered.
 *
 * Left alone, the library writes a waiting question straight behind the one in flight. The
 * shared pooler takes the real connection back as soon as the first answer is complete, so the
 * second answer is never passed on and that question waits for ever. On the live site this froze
 * the Home and Team screens. (The library's `max_pipeline: 0` would also stop it, but it breaks
 * transactions.) Inside a transaction the pooler keeps the connection, so those questions are
 * left as they are.
 */
export function oneAtATime<T extends Record<string, unknown>>(
  client: postgres.Sql<T>,
): postgres.Sql<T> {
  type Unsafe = postgres.Sql<T>['unsafe'];
  const unsafe: Unsafe = (query, parameters, queryOptions) => {
    const options: NonNullable<Parameters<Unsafe>[2]> = { ...ONE_AT_A_TIME, ...queryOptions };
    return client.unsafe(query, parameters, options);
  };
  return new Proxy(client, {
    get: (target, key, receiver) =>
      key === 'unsafe' ? unsafe : (Reflect.get(target, key, receiver) as unknown),
  });
}

/** Opens a database client (see `clientOptions` and `oneAtATime`). */
export function createDb(url: string, options: { max?: number; idleTimeoutSeconds?: number } = {}) {
  const client = postgres(url, clientOptions(url, options));
  return { db: drizzle(oneAtATime(client), { schema }), close: () => client.end() };
}

export type Db = ReturnType<typeof createDb>['db'];
/** The handle inside `db.transaction(async (tx) => ...)`; services pass it down. */
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
