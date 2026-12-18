import 'server-only';
import { randomBytes } from 'node:crypto';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { branch, conversation, flowSession, lead, message } from '@/db/schema';
import { serverEnv } from '@/lib/env';
import { UserError } from '@/lib/result';
import { actorStaffId, assertActor, SYSTEM, type Actor } from '@/modules/access';
import { audit } from '@/modules/audit';
import { loadSettings } from '@/modules/settings';
import { decide } from './bot';
import { classifierOn, secondOpinion } from './classifier';
import { markEventDone, recordEvent } from './events';
import type { InboundContent, InboundEvent, InboundMessage, InboundStatus } from './inbound';
import { adCodeIn, isUrgent, type Intent } from './intent';
import { shownText, wireOf, type Outgoing } from './outgoing';
import { chatById, contextFor, isSimulated, openChat, type Chat } from './people';
import { sendToWhatsApp } from './transport';

/**
 * Messages in and out. Every message is stored first and sent second, so the chat in the app is
 * always complete, whether or not Meta is connected. With no WhatsApp number configured, and for
 * chats from the in-app phone, nothing leaves the server.
 */

/** How long a form opened from a message can be used. A technical limit, not a business rule. */
const FORM_MINUTES = 30;
/** WhatsApp lets a business write freely for this long after the person's last message. */
export const REPLY_WINDOW_HOURS = 24;

interface Stored {
  id: string;
  outgoing: Outgoing;
}

/** What the person sent, as the chat screen shows it. */
function inboundText(content: InboundContent): { kind: string; body: string } {
  switch (content.type) {
    case 'text':
      return { kind: 'text', body: content.text };
    case 'button':
    case 'list':
      return { kind: 'text', body: content.title };
    case 'form':
      return { kind: 'form', body: 'Finished the form' };
    case 'location':
      return { kind: 'location', body: 'Sent a location' };
    case 'other':
      return { kind: 'text', body: `Sent something this chat cannot show (${content.waType})` };
  }
}

/** Stores outgoing messages in order. A form message gets its form session here. */
async function store(
  tx: Tx,
  chat: Chat,
  list: readonly Outgoing[],
  now: Date,
  staffId: string | null,
): Promise<Stored[]> {
  const stored: Stored[] = [];
  for (const [index, item] of list.entries()) {
    let outgoing = item;
    if (outgoing.kind === 'form') {
      const token = randomBytes(24).toString('base64url');
      await tx.insert(flowSession).values({
        token,
        conversationId: chat.id,
        kind: outgoing.form,
        expiresAt: new Date(now.getTime() + FORM_MINUTES * 60_000),
      });
      outgoing = { ...outgoing, token };
    }
    const [row] = await tx
      .insert(message)
      .values({
        conversationId: chat.id,
        direction: 'out',
        kind: outgoing.kind,
        body: shownText(outgoing),
        payload: outgoing,
        status: 'queued',
        sentByStaffId: staffId,
        // A millisecond apart, so the chat always lists them in the order they were said.
        createdAt: new Date(now.getTime() + 1 + index),
      })
      .returning({ id: message.id });
    if (row) stored.push({ id: row.id, outgoing });
  }
  if (stored.length > 0) {
    await tx
      .update(conversation)
      .set({ lastMessageAt: new Date(now.getTime() + stored.length) })
      .where(eq(conversation.id, chat.id));
  }
  return stored;
}

/** Sends what was stored and records how each send went. Never throws. */
async function deliver(db: Db, chat: Chat, stored: readonly Stored[]): Promise<void> {
  const env = serverEnv();
  for (const item of stored) {
    let status: 'sent' | 'failed' | 'not_configured' = 'not_configured';
    let waMessageId: string | null = null;
    let error: string | null = null;
    if (!isSimulated(chat)) {
      try {
        const result = await sendToWhatsApp(
          wireOf(
            item.outgoing,
            { waUserId: chat.waUserId ?? undefined, phone: chat.phone ?? undefined },
            env,
          ),
        );
        status = result.status;
        if (result.status === 'sent') waMessageId = result.waMessageId;
        if (result.status === 'failed') error = result.error;
      } catch (problem) {
        status = 'failed';
        error = problem instanceof Error ? problem.message : 'The message could not be built.';
      }
    }
    await db.update(message).set({ status, waMessageId, error }).where(eq(message.id, item.id));
  }
}

/** One line for staff from the four answers, written when the last one arrives. */
async function writeSummary(tx: Tx, leadId: string): Promise<void> {
  const [row] = await tx
    .select({
      wants: lead.wants,
      howSoon: lead.howSoon,
      beenBefore: lead.beenBefore,
      branchName: branch.name,
    })
    .from(lead)
    .leftJoin(branch, eq(branch.id, lead.branchId))
    .where(eq(lead.id, leadId))
    .limit(1);
  if (!row) return;
  const what =
    row.wants && row.wants !== 'Not sure yet' ? row.wants : 'Not sure what they need yet';
  const where = row.branchName ? ` at ${row.branchName}` : '';
  const when = row.howSoon ? `, ${row.howSoon.toLowerCase()}` : '';
  const before =
    row.beenBefore === null
      ? ''
      : row.beenBefore
        ? ' Has been to STAIRS before.'
        : ' New to STAIRS.';
  await tx
    .update(lead)
    .set({ summary: `${what}${where}${when}.${before}` })
    .where(eq(lead.id, leadId));
}

/** Says something in a chat: stored, then sent. For forms' follow-ups and timed messages. */
export async function say(
  db: Db,
  chatId: string,
  list: readonly Outgoing[],
  now = new Date(),
): Promise<void> {
  if (list.length === 0) return;
  const chat = await chatById(db, chatId);
  if (!chat) return;
  const stored = await db.transaction((tx) => store(tx, chat, list, now, null));
  await deliver(db, chat, stored);
}

/**
 * Takes one message from a person: stores it, lets the assistant answer unless a staff member
 * has taken the chat over, and sends the answer. A message Meta repeats is stored once.
 */
export async function receive(
  db: Db,
  event: InboundMessage,
  now = new Date(),
): Promise<{ chatId: string; replies: number } | null> {
  // The optional AI second opinion is asked before the transaction opens, so no database lock is
  // ever held while waiting on another service. Urgent messages never go to it.
  let hint: Intent | null = null;
  if (event.content.type === 'text' && classifierOn()) {
    const words = (await loadSettings(db))['bot.emergency_words'];
    if (!isUrgent(event.content.text, words) && !adCodeIn(event.content.text)) {
      hint = await secondOpinion(event.content.text, event.from.name ?? null);
    }
  }
  const outcome = await db.transaction(async (tx) => {
    const text = event.content.type === 'text' ? event.content.text : undefined;
    const chat = await openChat(tx, event.from, { referral: event.referral, text }, now);
    const shown = inboundText(event.content);
    const kept = await tx
      .insert(message)
      .values({
        conversationId: chat.id,
        direction: 'in',
        kind: shown.kind,
        body: shown.body.slice(0, 4000),
        payload: event.content,
        waMessageId: event.waMessageId,
        status: 'received',
        createdAt: now,
      })
      .onConflictDoNothing({ target: message.waMessageId })
      .returning({ id: message.id });
    if (kept.length === 0) return null;
    await tx
      .update(conversation)
      .set({
        lastInboundAt: now,
        lastMessageAt: now,
        unread: sql`${conversation.unread} + 1`,
        displayName: chat.displayName,
      })
      .where(eq(conversation.id, chat.id));
    if (chat.state !== 'bot') return { chat, stored: [] as Stored[] };

    const decision = decide({ ...(await contextFor(tx, chat, now)), hint }, event.content);
    if (chat.leadId && (decision.lead || decision.qualified)) {
      await tx
        .update(lead)
        .set({
          ...decision.lead,
          ...(decision.qualified
            ? {
                stage: sql`case when ${lead.stage} = 'new' then 'qualified'::lead_stage else ${lead.stage} end`,
              }
            : {}),
        })
        .where(eq(lead.id, chat.leadId));
    }
    if (chat.leadId && decision.qualified) await writeSummary(tx, chat.leadId);
    if (decision.step !== undefined || decision.handOff) {
      await tx
        .update(conversation)
        .set({
          ...(decision.step !== undefined ? { step: decision.step } : {}),
          ...(decision.handOff ? { state: 'staff' as const, assignedStaffId: null } : {}),
        })
        .where(eq(conversation.id, chat.id));
    }
    if (decision.urgent) {
      // No words from the message are kept here: only that it happened, and in which chat.
      await audit(tx, SYSTEM, 'chat.urgent', 'conversation', chat.id);
    }
    const stored = await store(tx, chat, decision.say, now, null);
    if (stored.length > 0 && chat.leadId) {
      await tx
        .update(lead)
        .set({ firstReplyAt: new Date(now.getTime() + 1) })
        .where(and(eq(lead.id, chat.leadId), isNull(lead.firstReplyAt)));
    }
    return { chat, stored };
  });
  if (!outcome) return null;
  await deliver(db, outcome.chat, outcome.stored);
  return { chatId: outcome.chat.id, replies: outcome.stored.length };
}

/**
 * A staff member writes in a chat. Doing so takes the chat over from the assistant. WhatsApp only
 * allows free text within 24 hours of the person's last message.
 */
export async function replyAsStaff(
  db: Db,
  actor: Actor,
  input: { chatId: string; text: string },
  now = new Date(),
): Promise<void> {
  const text = input.text.trim();
  if (text.length < 1) throw new UserError('Write a message first.');
  if (text.length > 1000)
    throw new UserError('That message is too long. Keep it under 1,000 letters.');
  if (actor.kind !== 'staff') throw new UserError('Only staff can reply in a chat.');
  const result = await db.transaction(async (tx) => {
    const [row] = await tx
      .select({
        id: conversation.id,
        lastInboundAt: conversation.lastInboundAt,
        branchId: lead.branchId,
      })
      .from(conversation)
      .leftJoin(lead, eq(lead.id, conversation.leadId))
      .where(eq(conversation.id, input.chatId))
      .limit(1)
      .for('update', { of: conversation });
    if (!row) throw new UserError('That chat could not be found.');
    assertActor(actor, 'leads.work', { branchId: row.branchId ?? undefined });
    const quietFor = row.lastInboundAt ? now.getTime() - row.lastInboundAt.getTime() : Infinity;
    if (quietFor > REPLY_WINDOW_HOURS * 3_600_000) {
      throw new UserError(
        `It is more than ${String(REPLY_WINDOW_HOURS)} hours since their last message. WhatsApp only lets us write freely within that time.`,
      );
    }
    const chat = await chatById(tx, row.id);
    if (!chat) throw new UserError('That chat could not be found.');
    await tx
      .update(conversation)
      .set({ state: 'staff', assignedStaffId: actor.user.actor.id, unread: 0 })
      .where(eq(conversation.id, row.id));
    const stored = await store(tx, chat, [{ kind: 'text', body: text }], now, actorStaffId(actor));
    await audit(tx, actor, 'chat.reply', 'conversation', row.id);
    return { chat, stored };
  });
  await deliver(db, result.chat, result.stored);
}

/** Whether WhatsApp still lets us write freely to this chat. */
export function insideWindow(lastInboundAt: Date | null, now: Date): boolean {
  return (
    lastInboundAt !== null &&
    now.getTime() - lastInboundAt.getTime() < REPLY_WINDOW_HOURS * 3_600_000
  );
}

const RANK: Record<string, number> = {
  queued: 0,
  not_configured: 0,
  sent: 1,
  delivered: 2,
  read: 3,
};

/** News from Meta about a message we sent: delivered, read, or failed. It never moves backwards. */
export async function noteStatus(db: Db, event: InboundStatus): Promise<void> {
  const [row] = await db
    .select({ id: message.id, status: message.status })
    .from(message)
    .where(eq(message.waMessageId, event.waMessageId))
    .limit(1);
  if (!row) return;
  if (event.status === 'failed') {
    await db
      .update(message)
      .set({
        status: 'failed',
        error: event.error?.slice(0, 500) ?? 'WhatsApp could not deliver it.',
      })
      .where(eq(message.id, row.id));
    return;
  }
  if ((RANK[event.status] ?? 0) <= (RANK[row.status] ?? 0)) return;
  await db.update(message).set({ status: event.status }).where(eq(message.id, row.id));
}

/**
 * Everything in one webhook from Meta. Each event is kept once under its own key, so a repeat is
 * skipped. One event failing does not stop the others.
 */
export async function handleEvents(db: Db, events: readonly InboundEvent[]): Promise<void> {
  for (const event of events) {
    if (!(await recordEvent(db, event))) continue;
    try {
      if (event.kind === 'message') await receive(db, event);
      else await noteStatus(db, event);
      await markEventDone(db, event.key);
    } catch (error) {
      console.error('whatsapp: an event could not be handled', event.key);
      await markEventDone(
        db,
        event.key,
        error instanceof Error ? error.message.slice(0, 500) : 'failed',
      );
    }
  }
}
