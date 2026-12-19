import 'server-only';
import { randomBytes } from 'node:crypto';
import { and, asc, desc, eq, gt, isNotNull, lt, ne } from 'drizzle-orm';
import type { Db } from '@/db';
import { ad, appointment, client, conversation, flowSession, message } from '@/db/schema';
import { istDay } from '@/lib/ist';
import { UserError } from '@/lib/result';
import { loadSettings } from '@/modules/settings';
import {
  AccessDeniedError,
  assertActor,
  assertCan,
  inBranch,
  type Actor,
  type CurrentUser,
} from '@/modules/access';
import { daySummary, summaryValues } from './day';
import type { Outgoing } from './outgoing';
import { SIM } from './people';
import type { TemplateKey } from './templates';
import { clientState, nudgeValues, OWNER_SIM, sendTimed, type Nudge } from './timed';

/**
 * The test phone inside the app. It plays the part of a person's WhatsApp so the whole journey
 * can be shown, and tried, without Meta: what is typed here goes through exactly the code a real
 * message does. Its chats carry an ID that starts with "SIM." and are never sent anywhere.
 */

/** Invented first names for a new person on the test phone. */
const NAMES = ['Rohan', 'Meera', 'Farhan', 'Tanvi', 'Joel', 'Ishita', 'Kabir', 'Nandini'] as const;

export function isPhoneId(value: string): boolean {
  return /^SIM\.[A-Za-z0-9.-]{1,80}$/.test(value);
}

/** A fresh person nobody has seen before. The name is part of the ID so it survives a reload. */
export function newPhoneId(): string {
  const name = NAMES[randomBytes(1).readUInt8(0) % NAMES.length] ?? 'Rohan';
  return `${SIM}n.${name}.${randomBytes(4).toString('hex')}`;
}

export function phoneName(id: string): string {
  if (id === OWNER_SIM) return 'Owner';
  return /^SIM\.n\.([A-Za-z]+)\./.exec(id)?.[1] ?? 'Test phone';
}

export interface PhoneMessage {
  id: string;
  direction: 'in' | 'out';
  kind: string;
  body: string;
  /** What was sent, with its buttons, list rows or form, for a message of ours. */
  sent: Outgoing | null;
  at: string;
  byStaff: boolean;
}

export interface PhoneChat {
  as: string;
  name: string;
  /** Null until the first message is sent. */
  chatId: string | null;
  state: 'bot' | 'staff' | 'closed';
  clientId: string | null;
  leadId: string | null;
  isOwner: boolean;
  messages: PhoneMessage[];
}

/**
 * Who may hold which test phone. A new person's phone: anyone who works with leads. A client's
 * phone: only staff of that client's branch, because the phone acts as the client (it shows
 * their sessions and can book, move and cancel their visits). The owner's phone: only someone
 * who may see the owner's Home, because the evening summary is the whole business in one message.
 */
export async function assertPhoneReach(db: Db, user: CurrentUser, as: string): Promise<void> {
  assertCan(user, 'leads.work');
  if (as === OWNER_SIM) {
    assertCan(user, 'home.view');
    return;
  }
  const [chat] = await db
    .select({ homeBranchId: client.homeBranchId })
    .from(conversation)
    .innerJoin(client, eq(client.id, conversation.clientId))
    .where(eq(conversation.waUserId, as))
    .limit(1);
  if (chat && !inBranch(user, chat.homeBranchId)) throw new AccessDeniedError('leads.work');
}

export async function phoneChat(db: Db, user: CurrentUser, as: string): Promise<PhoneChat | null> {
  if (!isPhoneId(as)) return null;
  await assertPhoneReach(db, user, as);
  const [chat] = await db.select().from(conversation).where(eq(conversation.waUserId, as)).limit(1);
  if (!chat) {
    return {
      as,
      name: phoneName(as),
      chatId: null,
      state: 'bot',
      clientId: null,
      leadId: null,
      isOwner: as === OWNER_SIM,
      messages: [],
    };
  }
  const rows = await db
    .select()
    .from(message)
    .where(eq(message.conversationId, chat.id))
    .orderBy(desc(message.createdAt))
    .limit(120);
  return {
    as,
    name: chat.displayName ?? phoneName(as),
    chatId: chat.id,
    state: chat.state,
    clientId: chat.clientId,
    leadId: chat.leadId,
    isOwner: as === OWNER_SIM,
    messages: rows.reverse().map((row) => ({
      id: row.id,
      direction: row.direction,
      kind: row.kind,
      body: row.body,
      sent: row.direction === 'out' ? (row.payload as Outgoing | null) : null,
      at: row.createdAt.toISOString(),
      byStaff: row.sentByStaffId !== null,
    })),
  };
}

/** The sample ads, for "someone who tapped an ad". */
export async function phoneAds(db: Db, user: CurrentUser) {
  assertCan(user, 'leads.work');
  return db
    .select({ code: ad.code, name: ad.name })
    .from(ad)
    .where(isNotNull(ad.code))
    .orderBy(asc(ad.name));
}

/**
 * A client of this branch whose next visit is already inside the notice period, so changing it
 * shows the fee. Null when nobody has one. For the "late change" scene on the test phone.
 */
export async function phoneLateVisit(
  db: Db,
  user: CurrentUser,
  branchId: string,
  now = new Date(),
): Promise<{ clientId: string; clientName: string; startsAt: Date; visitId: string } | null> {
  assertCan(user, 'leads.work');
  const settings = await loadSettings(db);
  const from = new Date(now.getTime() + 60 * 60_000);
  const until = new Date(now.getTime() + settings['cancel.notice_hours'] * 3_600_000);
  if (until <= from) return null;
  const [row] = await db
    .select({
      clientId: client.id,
      clientName: client.fullName,
      startsAt: appointment.startsAt,
      visitId: appointment.id,
    })
    .from(appointment)
    .innerJoin(client, eq(client.id, appointment.clientId))
    .where(
      and(
        eq(appointment.branchId, branchId),
        eq(appointment.status, 'booked'),
        isNotNull(appointment.clientPackageId),
        gt(appointment.startsAt, from),
        lt(appointment.startsAt, until),
      ),
    )
    .orderBy(asc(appointment.startsAt))
    .limit(1);
  return row ?? null;
}

export interface PhoneStory {
  clientId: string | null;
  leadId: string | null;
  clientName: string | null;
  /** Their latest visit that is not cancelled, once they have booked one. */
  visit: { id: string; day: string } | null;
}

/**
 * Where one test phone's person has got to: lead, client, and their latest visit. The demo
 * showcase follows one person through every scene with this.
 */
export async function phoneStory(
  db: Db,
  user: CurrentUser,
  as: string,
): Promise<PhoneStory | null> {
  if (!isPhoneId(as)) return null;
  await assertPhoneReach(db, user, as);
  const [chat] = await db
    .select({ clientId: conversation.clientId, leadId: conversation.leadId })
    .from(conversation)
    .where(eq(conversation.waUserId, as))
    .limit(1);
  if (!chat) return { clientId: null, leadId: null, clientName: null, visit: null };
  if (!chat.clientId) return { ...chat, clientName: null, visit: null };
  const [person] = await db
    .select({ fullName: client.fullName })
    .from(client)
    .where(eq(client.id, chat.clientId))
    .limit(1);
  const [latest] = await db
    .select({ id: appointment.id, startsAt: appointment.startsAt })
    .from(appointment)
    .where(and(eq(appointment.clientId, chat.clientId), ne(appointment.status, 'cancelled')))
    .orderBy(desc(appointment.createdAt))
    .limit(1);
  return {
    ...chat,
    clientName: person?.fullName ?? null,
    visit: latest ? { id: latest.id, day: istDay(latest.startsAt) } : null,
  };
}

/** Opens the test phone as an existing client. Their chat is made the first time. */
export async function phoneAsClient(db: Db, actor: Actor, clientId: string): Promise<string> {
  const [person] = await db
    .select({ id: client.id, fullName: client.fullName, homeBranchId: client.homeBranchId })
    .from(client)
    .where(eq(client.id, clientId))
    .limit(1);
  if (!person) throw new UserError('That client could not be found.');
  assertActor(actor, 'leads.work', { branchId: person.homeBranchId });
  const as = `${SIM}c.${person.id}`;
  await db
    .insert(conversation)
    .values({ waUserId: as, clientId: person.id, displayName: person.fullName })
    .onConflictDoNothing();
  return as;
}

/** Opens the test phone as the owner, where the evening summary arrives. */
export async function phoneAsOwner(db: Db, actor: Actor): Promise<string> {
  assertActor(actor, 'leads.work');
  assertActor(actor, 'home.view');
  await db
    .insert(conversation)
    .values({ waUserId: OWNER_SIM, displayName: 'Owner' })
    .onConflictDoNothing();
  return OWNER_SIM;
}

/** The test phone this form was opened from, or null when it was not opened from one. */
export async function isPhoneForm(db: Db, token: string): Promise<string | null> {
  const [row] = await db
    .select({ waUserId: conversation.waUserId })
    .from(flowSession)
    .innerJoin(conversation, eq(conversation.id, flowSession.conversationId))
    .where(eq(flowSession.token, token))
    .limit(1);
  return row?.waUserId?.startsWith(SIM) ? row.waUserId : null;
}

export const SEND_NOW = [
  'visit_reminder',
  'sessions_low',
  'package_ending',
  'missed_you',
  'day_summary',
] as const satisfies readonly TemplateKey[];

/**
 * Sends one of the timed messages to a test phone chat straight away, so the meeting does not
 * have to wait for tomorrow. It says what would really be sent for this client today.
 */
export async function sendNow(
  db: Db,
  actor: Actor,
  input: { as: string; key: (typeof SEND_NOW)[number] },
  now = new Date(),
): Promise<void> {
  assertActor(actor, 'leads.work');
  if (!isPhoneId(input.as)) throw new UserError('Only the test phone can do this.');
  if (actor.kind === 'staff') await assertPhoneReach(db, actor.user, input.as);
  // The owner never writes first: their phone only receives. So it is opened here if need be,
  // which is the case when Home's link is the first thing pressed after the data is rebuilt.
  if (input.as === OWNER_SIM) await phoneAsOwner(db, actor);
  const [chat] = await db
    .select({ id: conversation.id, clientId: conversation.clientId })
    .from(conversation)
    .where(eq(conversation.waUserId, input.as))
    .limit(1);
  if (!chat) throw new UserError('Send a first message from this phone, then try again.');

  if (input.key === 'day_summary') {
    if (input.as !== OWNER_SIM)
      throw new UserError('The summary goes to the owner. Open the owner’s phone.');
    const values = summaryValues(await daySummary(db, istDay(now)));
    await sendTimed(db, chat.id, 'day_summary', values, now);
    return;
  }
  if (!chat.clientId)
    throw new UserError('This person is not a client yet, so there is nothing to remind them of.');
  const state = await clientState(db, chat.clientId, now);
  const lines = state.packages.flatMap((pack) =>
    pack.lines.filter((line) => line.bookable && line.left > 0).map((line) => ({ pack, line })),
  );
  let nudge: Nudge;
  if (input.key === 'visit_reminder') {
    const visit = state.visits[0];
    if (!visit)
      throw new UserError(
        'This client has no visit booked, so there is nothing to remind them of.',
      );
    nudge = { kind: 'visit_reminder', appointmentId: visit.id };
  } else if (input.key === 'sessions_low') {
    const low = [...lines].sort((a, b) => a.line.left - b.line.left)[0];
    if (!low) throw new UserError('This client has no sessions left in a package.');
    nudge = { kind: 'sessions_low', packageId: low.pack.id, serviceId: low.line.serviceId };
  } else if (input.key === 'package_ending') {
    const ending = [...lines].sort((a, b) => a.pack.expiresOn.localeCompare(b.pack.expiresOn))[0];
    if (!ending) throw new UserError('This client has no sessions left in a package.');
    nudge = { kind: 'package_ending', packageId: ending.pack.id };
  } else {
    if (lines.length === 0) throw new UserError('This client has no sessions left in a package.');
    if (state.visits.length > 0) {
      throw new UserError('This client has a visit booked, so "we miss you" would not be sent.');
    }
    nudge = { kind: 'missed_you' };
  }
  const values = await nudgeValues(db, chat.clientId, nudge, now);
  if (!values) throw new UserError('There is nothing to send for this client right now.');
  await sendTimed(db, chat.id, nudge.kind, values, now);
}
