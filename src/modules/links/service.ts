import 'server-only';
import { and, eq, gt, inArray, isNull } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { appointment, client, clientLink } from '@/db/schema';
import { serverEnv } from '@/lib/env';
import { UserError } from '@/lib/result';
import {
  AccessDeniedError,
  assertActor,
  inBranch,
  type Action,
  type Actor,
} from '@/modules/access';
import { audit } from '@/modules/audit';
import { loadSettings } from '@/modules/settings';
import {
  expiryFor,
  hashToken,
  linkIsOpen,
  linkPath,
  looksLikeToken,
  newToken,
  sameHash,
  type LinkPurpose,
} from './tokens';

/**
 * Private links for clients. Making one gives back the secret once; after that only its hash
 * exists. Opening one never says why it failed: wrong, expired and used-up all look the same.
 */

/**
 * Who may make which link. A form link is handed over at the desk or sent by the app; a plan
 * link opens health data (the pain line), so only people who may read health data make one.
 */
const MAY_MAKE: Record<LinkPurpose, Action> = { intake: 'visits.step', plan: 'health.read' };

function linkSecret(): string {
  const secret = serverEnv().LINK_SECRET;
  if (!secret) throw new Error('LINK_SECRET is not set, so client links cannot be made.');
  return secret;
}

/** Staff tied to a branch make links only for that branch's clients, or people it has seen. */
async function assertInReach(
  db: Db | Tx,
  actor: Actor,
  clientId: string,
  action: Action,
): Promise<void> {
  const [person] = await db
    .select({ homeBranchId: client.homeBranchId })
    .from(client)
    .where(eq(client.id, clientId))
    .limit(1);
  if (!person) throw new UserError('That client could not be found.');
  if (actor.kind !== 'staff' || inBranch(actor.user, person.homeBranchId)) return;
  const branchIds = actor.user.staff.branchIds;
  if (branchIds.length > 0) {
    const [visit] = await db
      .select({ id: appointment.id })
      .from(appointment)
      .where(and(eq(appointment.clientId, clientId), inArray(appointment.branchId, branchIds)))
      .limit(1);
    if (visit) return;
  }
  throw new AccessDeniedError(action);
}

export interface NewLink {
  linkId: string;
  /** The secret. It exists only here and in the address given to the client. */
  token: string;
  /** `/p/<token>` */
  path: string;
  expiresAt: Date;
  /** How many days it works for. */
  days: number;
}

/**
 * Makes a private link for a client. Pass a transaction to keep the link and its audit line
 * together. Clients cannot make links for themselves.
 */
export async function createLink(
  db: Db | Tx,
  actor: Actor,
  input: { clientId: string; purpose: LinkPurpose },
  now = new Date(),
): Promise<NewLink> {
  const action = MAY_MAKE[input.purpose];
  if (actor.kind === 'client') throw new AccessDeniedError(action);
  assertActor(actor, action);
  await assertInReach(db, actor, input.clientId, action);
  const token = newToken();
  const settings = await loadSettings(db);
  const days = settings[input.purpose === 'intake' ? 'links.intake_days' : 'links.plan_days'];
  const expiresAt = expiryFor(input.purpose, now, days);
  // A new link ends the client's earlier links of the same kind. That is how staff take back a
  // link that was forwarded or sent to the wrong person: make a new one.
  await db
    .update(clientLink)
    .set({ expiresAt: now })
    .where(
      and(
        eq(clientLink.clientId, input.clientId),
        eq(clientLink.purpose, input.purpose),
        gt(clientLink.expiresAt, now),
      ),
    );
  const [row] = await db
    .insert(clientLink)
    .values({
      clientId: input.clientId,
      purpose: input.purpose,
      tokenHash: hashToken(token, linkSecret()),
      expiresAt,
      createdAt: now,
    })
    .returning({ id: clientLink.id });
  if (!row) throw new Error('The link could not be saved.');
  await audit(db, actor, 'link.create', 'client_link', row.id, {
    clientId: input.clientId,
    purpose: input.purpose,
  });
  return { linkId: row.id, token, path: linkPath(token), expiresAt, days };
}

export interface OpenLink {
  linkId: string;
  clientId: string;
  purpose: LinkPurpose;
}

/**
 * The client and purpose behind a token, or null. Null covers every reason alike: not one of
 * ours, expired, or already used.
 */
export async function openLink(
  db: Db | Tx,
  token: string,
  now = new Date(),
): Promise<OpenLink | null> {
  const secret = serverEnv().LINK_SECRET;
  if (!secret || !looksLikeToken(token)) return null;
  const hash = hashToken(token, secret);
  const [row] = await db
    .select({
      id: clientLink.id,
      clientId: clientLink.clientId,
      purpose: clientLink.purpose,
      tokenHash: clientLink.tokenHash,
      expiresAt: clientLink.expiresAt,
      usedAt: clientLink.usedAt,
    })
    .from(clientLink)
    .where(eq(clientLink.tokenHash, hash))
    .limit(1);
  // The same comparison is made whether or not a row came back.
  const matches = sameHash(row?.tokenHash ?? '0'.repeat(hash.length), hash);
  if (!row || !matches || !linkIsOpen(row, now)) return null;
  return { linkId: row.id, clientId: row.clientId, purpose: row.purpose };
}

/**
 * Uses a link up, inside the transaction that does the link's one job. True for exactly one
 * caller: a second try, a wrong client or purpose, or an expired link all get false.
 */
export async function spendLink(tx: Db | Tx, link: OpenLink, now = new Date()): Promise<boolean> {
  const rows = await tx
    .update(clientLink)
    .set({ usedAt: now })
    .where(
      and(
        eq(clientLink.id, link.linkId),
        eq(clientLink.clientId, link.clientId),
        eq(clientLink.purpose, link.purpose),
        isNull(clientLink.usedAt),
        gt(clientLink.expiresAt, now),
      ),
    )
    .returning({ id: clientLink.id });
  return rows.length === 1;
}
