import { createHash, timingSafeEqual } from 'node:crypto';
import { appDb } from '@/db';
import { serverEnv } from '@/lib/env';
import { tick } from '@/modules/jobs';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

function allowed(request: Request): boolean {
  const secret = serverEnv().JOBS_SECRET;
  const given = /^Bearer (.+)$/.exec(request.headers.get('authorization') ?? '')?.[1];
  if (!secret || !given) return false;
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(given), digest(secret));
}

/**
 * Called on a schedule to send reminders, nudges and the evening summary. Only a caller with the
 * jobs secret gets in. Vercel's scheduler calls with GET; anything else may POST.
 */
async function run(request: Request): Promise<Response> {
  if (!allowed(request)) return new Response('Unauthorized', { status: 401 });
  const result = await tick(appDb());
  return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
}

export const GET = run;
export const POST = run;
