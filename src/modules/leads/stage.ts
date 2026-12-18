import 'server-only';
import { and, eq, inArray } from 'drizzle-orm';
import type { Tx } from '@/db';
import { lead } from '@/db/schema';

const ORDER = ['new', 'qualified', 'booked', 'came_in', 'bought'] as const;
export type ReachedStage = (typeof ORDER)[number];

/**
 * Moves a client's lead forward when something real happens: a booking, a first visit, a sale.
 * It only ever moves forward, and a lead marked lost is left alone.
 */
export async function leadReached(tx: Tx, clientId: string, stage: ReachedStage): Promise<void> {
  const earlier = ORDER.slice(0, ORDER.indexOf(stage));
  if (earlier.length === 0) return;
  await tx
    .update(lead)
    .set({ stage })
    .where(and(eq(lead.clientId, clientId), inArray(lead.stage, [...earlier])));
}
