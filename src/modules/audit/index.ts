/** Who changed what. Every write adds one line; lines are never changed. */
import 'server-only';
import type { Db, Tx } from '@/db';
import { auditEvent } from '@/db/schema';
import type { Actor } from '@/modules/access';

/**
 * Adds one line to the record, inside the same transaction as the change itself. `detail` holds
 * what a reader needs to understand it later; never health answers or notes.
 */
export async function audit(
  tx: Db | Tx,
  actor: Actor,
  action: string,
  entity: string,
  entityId: string,
  detail?: Record<string, unknown>,
): Promise<void> {
  await tx.insert(auditEvent).values({
    actorKind: actor.kind,
    actorStaffId: actor.kind === 'staff' ? actor.user.actor.id : null,
    viewingAsStaffId: actor.kind === 'staff' && actor.user.viewingAs ? actor.user.staff.id : null,
    action,
    entity,
    entityId,
    detail: actor.kind === 'client' ? { ...detail, clientId: actor.clientId } : (detail ?? null),
  });
}
