import { sql } from 'drizzle-orm';
import { appDb } from '@/db';
import { serverEnv } from '@/lib/env';

export const dynamic = 'force-dynamic';

/** Says whether the app is up and can reach its database. Holds nothing private. */
export async function GET(): Promise<Response> {
  const env = serverEnv();
  let database: 'ok' | 'down' = 'down';
  try {
    await appDb().execute(sql`select 1`);
    database = 'ok';
  } catch {
    // Reported as "down" below; the reason goes to the server log, not to the caller.
    console.error('health: the database did not answer');
  }
  return Response.json(
    {
      status: database === 'ok' ? 'ok' : 'degraded',
      database,
      commit: env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? 'local',
      region: env.VERCEL_REGION ?? 'local',
      environment: env.VERCEL_ENV ?? 'local',
    },
    { status: database === 'ok' ? 200 : 503, headers: { 'Cache-Control': 'no-store' } },
  );
}
