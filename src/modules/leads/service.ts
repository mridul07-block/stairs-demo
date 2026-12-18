import 'server-only';
import { desc, eq } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { conversation, lead } from '@/db/schema';
import { UserError } from '@/lib/result';
import { actorStaffId, assertActor, type Actor } from '@/modules/access';
import { audit } from '@/modules/audit';
import {
  canHandBack,
  canLose,
  canTakeOver,
  lostReasonOf,
  moveProblem,
  reopenedStage,
  STAGE_LABEL,
  type LeadStage,
} from './rules';

/**
 * Everything a person may change about a lead. Each function checks who is asking, then does its
 * work in one transaction with one audit line. The audit line holds stages and ids only, never
 * what was typed or said.
 *
 * "Booked", "Came in" and "Bought" are normally reached by the real thing happening (a booking,
 * a first visit, a sale) through `leadReached`. The moves here are for the desk to put right what
 * the app could not see, such as a booking taken on the phone.
 */

/** The lead as the rules need it, locked until the transaction ends. */
async function lockLead(tx: Tx, leadId: string) {
  const [row] = await tx
    .select({
      id: lead.id,
      stage: lead.stage,
      branchId: lead.branchId,
      wants: lead.wants,
      howSoon: lead.howSoon,
      beenBefore: lead.beenBefore,
    })
    .from(lead)
    .where(eq(lead.id, leadId))
    .limit(1)
    .for('update');
  if (!row) throw new UserError('That lead could not be found. It may have been removed.');
  return row;
}

function assertMayWork(actor: Actor, row: { branchId: string | null }): void {
  assertActor(actor, 'leads.work', { branchId: row.branchId ?? undefined });
}

/** Moves a lead forward by hand. Returns the stage it is now in. */
export async function moveLead(
  db: Db | Tx,
  actor: Actor,
  input: { leadId: string; stage: LeadStage },
): Promise<LeadStage> {
  return db.transaction(async (tx) => {
    const row = await lockLead(tx, input.leadId);
    assertMayWork(actor, row);
    const problem = moveProblem(row.stage, input.stage);
    if (problem) throw new UserError(problem);
    await tx.update(lead).set({ stage: input.stage }).where(eq(lead.id, row.id));
    await audit(tx, actor, 'lead.move', 'lead', row.id, { from: row.stage, to: input.stage });
    return input.stage;
  });
}

/** Marks a lead lost. The reason is required: it is how STAIRS learns why people do not buy. */
export async function loseLead(
  db: Db | Tx,
  actor: Actor,
  input: { leadId: string; reason: string },
): Promise<void> {
  const reason = lostReasonOf(input.reason);
  await db.transaction(async (tx) => {
    const row = await lockLead(tx, input.leadId);
    assertMayWork(actor, row);
    if (!canLose(row.stage)) {
      throw new UserError(
        row.stage === 'lost'
          ? 'This lead is already marked lost.'
          : 'This person has bought a package, so they cannot be marked lost.',
      );
    }
    if (!reason) throw new UserError('Say in a few words why this lead was lost.');
    await tx.update(lead).set({ stage: 'lost', lostReason: reason }).where(eq(lead.id, row.id));
    await audit(tx, actor, 'lead.lose', 'lead', row.id, { from: row.stage });
  });
}

/** Brings a lost lead back. Returns the stage it went back to. */
export async function reopenLead(
  db: Db | Tx,
  actor: Actor,
  input: { leadId: string },
): Promise<LeadStage> {
  return db.transaction(async (tx) => {
    const row = await lockLead(tx, input.leadId);
    assertMayWork(actor, row);
    if (row.stage !== 'lost') {
      throw new UserError(`This lead is not lost. It is in "${STAGE_LABEL[row.stage]}".`);
    }
    const to = reopenedStage(row);
    await tx.update(lead).set({ stage: to, lostReason: null }).where(eq(lead.id, row.id));
    await audit(tx, actor, 'lead.reopen', 'lead', row.id, { to });
    return to;
  });
}

/** The lead's chat, locked. A lead that never wrote on WhatsApp has none. */
async function lockChat(tx: Tx, leadId: string) {
  const [chat] = await tx
    .select({
      id: conversation.id,
      state: conversation.state,
      assignedStaffId: conversation.assignedStaffId,
    })
    .from(conversation)
    .where(eq(conversation.leadId, leadId))
    .orderBy(desc(conversation.lastMessageAt))
    .limit(1)
    .for('update');
  if (!chat) throw new UserError('This person has no WhatsApp chat with us yet.');
  return chat;
}

/**
 * A person takes the chat: from now on the assistant stays quiet in it and this person answers.
 * Taking a chat a colleague holds is allowed; it becomes yours.
 */
export async function takeOverChat(
  db: Db | Tx,
  actor: Actor,
  input: { leadId: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await lockLead(tx, input.leadId);
    assertMayWork(actor, row);
    const chat = await lockChat(tx, row.id);
    const staffId = actorStaffId(actor);
    if (!canTakeOver(chat, staffId)) throw new UserError('You are already answering this chat.');
    await tx
      .update(conversation)
      .set({ state: 'staff', assignedStaffId: staffId })
      .where(eq(conversation.id, chat.id));
    await audit(tx, actor, 'lead.take_over', 'lead', row.id, {
      conversationId: chat.id,
      from: chat.state,
    });
  });
}

/** Gives the chat back to the assistant, which answers again from the next message. */
export async function handBackChat(
  db: Db | Tx,
  actor: Actor,
  input: { leadId: string },
): Promise<void> {
  await db.transaction(async (tx) => {
    const row = await lockLead(tx, input.leadId);
    assertMayWork(actor, row);
    const chat = await lockChat(tx, row.id);
    if (!canHandBack(chat.state)) {
      throw new UserError('The assistant is already answering this chat.');
    }
    await tx
      .update(conversation)
      .set({ state: 'bot', assignedStaffId: null })
      .where(eq(conversation.id, chat.id));
    await audit(tx, actor, 'lead.hand_back', 'lead', row.id, { conversationId: chat.id });
  });
}
