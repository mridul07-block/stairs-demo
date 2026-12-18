import 'server-only';
import { eq, sql } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { job } from '@/db/schema';

/**
 * Work to do later. Every job has a key that is accepted once, so however often the planner
 * runs, a reminder is queued once and sent once.
 */

export interface NewJob {
  kind: string;
  /** The same key is never queued twice. */
  key: string;
  payload: Record<string, unknown>;
  runAt?: Date;
}

/** Queues the job. False when a job with this key was queued before. */
export async function enqueue(db: Db | Tx, input: NewJob): Promise<boolean> {
  const added = await db
    .insert(job)
    .values({
      kind: input.kind,
      idempotencyKey: input.key,
      payload: input.payload,
      ...(input.runAt ? { runAt: input.runAt } : {}),
    })
    .onConflictDoNothing({ target: job.idempotencyKey })
    .returning({ id: job.id });
  return added.length > 0;
}

export interface Claimed {
  id: number;
  kind: string;
  payload: Record<string, unknown>;
  attempts: number;
  maxAttempts: number;
}

/** Minutes after which a job left "running" by a crashed run is picked up again. */
const STUCK_MINUTES = 10;

/**
 * Takes up to `limit` jobs that are due and marks them running. Two runs at the same moment
 * never take the same job.
 */
export async function claimDue(db: Db, now: Date, limit: number): Promise<Claimed[]> {
  const stuck = new Date(now.getTime() - STUCK_MINUTES * 60_000).toISOString();
  const rows = await db.execute<{
    id: string;
    kind: string;
    payload: Record<string, unknown>;
    attempts: number;
    max_attempts: number;
  }>(sql`
    update job set status = 'running', locked_at = ${now.toISOString()}::timestamptz,
                   attempts = attempts + 1
     where id in (
       select id from job
        where (status = 'queued' and run_at <= ${now.toISOString()}::timestamptz)
           or (status = 'running' and locked_at < ${stuck}::timestamptz)
        order by run_at
        limit ${limit}
        for update skip locked)
    returning id, kind, payload, attempts, max_attempts`);
  return rows.map((row) => ({
    id: Number(row.id),
    kind: row.kind,
    payload: row.payload,
    attempts: row.attempts,
    maxAttempts: row.max_attempts,
  }));
}

export async function markDone(db: Db, id: number, note?: string): Promise<void> {
  await db
    .update(job)
    .set({ status: 'done', doneAt: new Date(), lockedAt: null, lastError: note ?? null })
    .where(eq(job.id, id));
}

/** A failed job is tried again later, a little longer each time, until its attempts run out. */
export async function markFailed(
  db: Db,
  claimed: Claimed,
  error: string,
  now: Date,
): Promise<void> {
  const over = claimed.attempts >= claimed.maxAttempts;
  await db
    .update(job)
    .set({
      status: over ? 'failed' : 'queued',
      lockedAt: null,
      lastError: error.slice(0, 500),
      runAt: new Date(now.getTime() + claimed.attempts * 5 * 60_000),
    })
    .where(eq(job.id, claimed.id));
}
