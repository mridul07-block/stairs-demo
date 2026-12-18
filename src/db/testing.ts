import { inArray, like, sql } from 'drizzle-orm';
import { createDb, type Db } from './client';
import {
  appointment,
  auditEvent,
  client,
  clientLink,
  clientPackage,
  conversation,
  creditEntry,
  fee,
  flowSession,
  lead,
  message,
  payment,
  slotHold,
} from './schema';

const LOCAL_HOSTS = new Set(['127.0.0.1', 'localhost', '::1', '[::1]']);

/**
 * A connection for tests that need a real database (`pnpm test:db`). Only ever the database on
 * this PC: with any other address it returns null and those tests are skipped.
 */
export function localTestDb(): { db: Db; close: () => Promise<void> } | null {
  const url = process.env.DATABASE_URL;
  if (!url || !LOCAL_HOSTS.has(new URL(url).hostname)) return null;
  return createDb(url, { max: 1 });
}

/**
 * Removes everything a test created for its own clients. Visits and credit lines normally cannot
 * be deleted, so the rules are switched off for this one transaction. Tests only.
 */
export async function removeTestClients(db: Db, clientIds: string[]): Promise<void> {
  if (clientIds.length === 0) return;
  await db.transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    const visits = await tx
      .select({ id: appointment.id })
      .from(appointment)
      .where(inArray(appointment.clientId, clientIds));
    const visitIds = visits.map((row) => row.id);
    const packages = await tx
      .select({ id: clientPackage.id })
      .from(clientPackage)
      .where(inArray(clientPackage.clientId, clientIds));
    const packageIds = packages.map((row) => row.id);
    await tx.delete(payment).where(inArray(payment.clientId, clientIds));
    await tx.delete(fee).where(inArray(fee.clientId, clientIds));
    if (packageIds.length > 0) {
      await tx.delete(creditEntry).where(inArray(creditEntry.clientPackageId, packageIds));
    }
    const entityIds = [...visitIds, ...packageIds, ...clientIds];
    await tx.delete(auditEvent).where(inArray(auditEvent.entityId, entityIds));
    if (visitIds.length > 0) await tx.delete(appointment).where(inArray(appointment.id, visitIds));
    if (packageIds.length > 0) {
      await tx.delete(clientPackage).where(inArray(clientPackage.id, packageIds));
    }
    await tx.delete(client).where(inArray(client.id, clientIds));
  });
}

/**
 * Removes test chats (those whose WhatsApp ID starts with the given text) with their messages,
 * forms, kept times, enquiries and the clients they turned into. Tests only.
 */
export async function removeTestChats(db: Db, idStartsWith: string): Promise<void> {
  const chats = await db
    .select({ id: conversation.id, leadId: conversation.leadId, clientId: conversation.clientId })
    .from(conversation)
    .where(like(conversation.waUserId, `${idStartsWith}%`));
  if (chats.length === 0) return;
  const chatIds = chats.map((chat) => chat.id);
  const leadIds = chats.flatMap((chat) => (chat.leadId ? [chat.leadId] : []));
  const clientIds = chats.flatMap((chat) => (chat.clientId ? [chat.clientId] : []));
  await db.transaction(async (tx) => {
    await tx.execute(sql`set local session_replication_role = replica`);
    const sessions = await tx
      .select({ token: flowSession.token })
      .from(flowSession)
      .where(inArray(flowSession.conversationId, chatIds));
    const tokens = sessions.map((row) => row.token);
    if (tokens.length > 0) await tx.delete(slotHold).where(inArray(slotHold.holder, tokens));
    await tx.delete(auditEvent).where(inArray(auditEvent.entityId, [...chatIds, ...leadIds]));
    await tx.delete(flowSession).where(inArray(flowSession.conversationId, chatIds));
    await tx.delete(message).where(inArray(message.conversationId, chatIds));
    await tx.delete(conversation).where(inArray(conversation.id, chatIds));
    if (leadIds.length > 0) await tx.delete(lead).where(inArray(lead.id, leadIds));
    if (clientIds.length > 0) {
      await tx.delete(clientLink).where(inArray(clientLink.clientId, clientIds));
    }
  });
  await removeTestClients(db, clientIds);
}
