import 'server-only';
import { eq } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { whatsappEvent } from '@/db/schema';
import type { InboundEvent } from './inbound';

/**
 * Meta repeats a webhook until we answer, and sometimes after. Each event is kept once under its
 * own key, so a repeat is recognised and skipped.
 */

/** Stores the event. True only when it is new; false means it has been seen before. */
export async function recordEvent(db: Db | Tx, event: InboundEvent): Promise<boolean> {
  const stored = await db
    .insert(whatsappEvent)
    .values({ key: event.key, kind: event.kind, payload: event })
    .onConflictDoNothing()
    .returning({ key: whatsappEvent.key });
  return stored.length > 0;
}

/** Marks the event handled, with what went wrong if anything did. */
export async function markEventDone(db: Db | Tx, key: string, error?: string): Promise<void> {
  await db
    .update(whatsappEvent)
    .set({ processedAt: new Date(), error: error ?? null })
    .where(eq(whatsappEvent.key, key));
}
