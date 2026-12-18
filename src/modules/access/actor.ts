import { can, type Action } from './permissions';
import { AccessDeniedError, type CurrentUser } from './session';

/**
 * Who is behind a write. Staff act through the app. A client acts for themself, through WhatsApp
 * or their private link, and may only book and cancel their own visits. "System" is the app's own
 * timed work.
 */
export type Actor =
  { kind: 'staff'; user: CurrentUser } | { kind: 'client'; clientId: string } | { kind: 'system' };

export const SYSTEM: Actor = { kind: 'system' };

/** What a client may do for themself. Everything else is refused. */
const CLIENT_MAY: readonly Action[] = ['visits.book', 'visits.cancel'];

/** People not tied to a branch (the owner, marketing) may work in any; the rest only in theirs. */
export function inBranch(user: CurrentUser, branchId: string): boolean {
  return (
    user.role === 'owner' || user.role === 'marketing' || user.staff.branchIds.includes(branchId)
  );
}

/**
 * Throws unless this actor may do this, here, for this client. Every write calls it first. Give
 * the branch the write happens in and the client it is about whenever there is one.
 */
export function assertActor(
  actor: Actor,
  action: Action,
  about: { branchId?: string; clientId?: string } = {},
): void {
  if (actor.kind === 'system') return;
  if (actor.kind === 'client') {
    if (!CLIENT_MAY.includes(action) || about.clientId !== actor.clientId) {
      throw new AccessDeniedError(action);
    }
    return;
  }
  if (!can(actor.user.role, action)) throw new AccessDeniedError(action);
  if (about.branchId && !inBranch(actor.user, about.branchId)) throw new AccessDeniedError(action);
}

/** The signed-in person to record against a write, if a person made it. */
export function actorStaffId(actor: Actor): string | null {
  return actor.kind === 'staff' ? actor.user.actor.id : null;
}
