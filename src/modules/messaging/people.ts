import 'server-only';
import { and, asc, desc, eq, gte, ne, or, sql } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { ad, appointment, branch, client, conversation, lead, service, staff } from '@/db/schema';
import { istDay, istMinutes } from '@/lib/ist';
import { walletOf } from '@/modules/packages';
import { loadSettings } from '@/modules/settings';
import type { BotContext, Step } from './bot';
import type { InboundReferral, InboundSender } from './inbound';
import { adCodeIn } from './intent';
import { first } from './texts';

/** Who we are talking to: the chat, and the client or the enquiry behind it. */

/** Chats started from the in-app phone carry this in front of their ID and are never sent to Meta. */
export const SIM = 'SIM.';

export interface Chat {
  id: string;
  waUserId: string | null;
  phone: string | null;
  displayName: string | null;
  clientId: string | null;
  leadId: string | null;
  state: 'bot' | 'staff' | 'closed';
  step: Step | null;
  /** True when this message started the chat. */
  isNew: boolean;
}

export function isSimulated(chat: Pick<Chat, 'waUserId'>): boolean {
  return chat.waUserId?.startsWith(SIM) ?? false;
}

function same(sender: InboundSender, table: typeof conversation | typeof client | typeof lead) {
  const parts = [
    ...(sender.waUserId ? [eq(table.waUserId, sender.waUserId)] : []),
    ...(sender.phone ? [eq(table.phone, sender.phone)] : []),
  ];
  return parts.length > 0 ? or(...parts) : sql`false`;
}

/** The ad a first message came from: Meta's referral, or the demo link's short code. */
async function adFor(
  tx: Tx,
  referral: InboundReferral | undefined,
  text: string | undefined,
): Promise<{ id: string; simulated: boolean } | null> {
  if (referral?.sourceId) {
    const [found] = await tx.select({ id: ad.id }).from(ad).where(eq(ad.metaId, referral.sourceId));
    if (found) return { id: found.id, simulated: false };
  }
  const code = text ? adCodeIn(text) : null;
  if (code) {
    const [found] = await tx.select({ id: ad.id }).from(ad).where(eq(ad.code, code)).limit(1);
    if (found) return { id: found.id, simulated: true };
  }
  return null;
}

/**
 * Finds the chat for whoever wrote, or starts one. A first message from someone we do not know
 * becomes an enquiry (a lead), with the ad it came from when there was one.
 */
export async function openChat(
  tx: Tx,
  sender: InboundSender,
  about: { referral?: InboundReferral; text?: string },
  now: Date,
): Promise<Chat> {
  if (!sender.waUserId && !sender.phone) throw new Error('A message came from nobody.');
  const [found] = await tx
    .select()
    .from(conversation)
    .where(same(sender, conversation))
    .limit(1)
    .for('update');
  if (found) {
    let clientId = found.clientId;
    if (!clientId) {
      // They may have become a client since, for example by booking at the desk.
      const [person] = await tx.select({ id: client.id }).from(client).where(same(sender, client));
      if (person) {
        clientId = person.id;
        await tx.update(conversation).set({ clientId }).where(eq(conversation.id, found.id));
      }
    }
    return {
      id: found.id,
      waUserId: found.waUserId,
      phone: found.phone,
      displayName: found.displayName ?? sender.name ?? null,
      clientId,
      leadId: found.leadId,
      state: found.state,
      step: (found.step as Step | null) ?? null,
      isNew: false,
    };
  }

  const [person] = await tx.select({ id: client.id }).from(client).where(same(sender, client));
  let leadId: string | null = null;
  if (!person) {
    const [asked] = await tx
      .select({ id: lead.id })
      .from(lead)
      .where(and(same(sender, lead), ne(lead.stage, 'lost')))
      .orderBy(desc(lead.firstMessageAt))
      .limit(1);
    if (asked) {
      leadId = asked.id;
    } else {
      const from = await adFor(tx, about.referral, about.text);
      const [made] = await tx
        .insert(lead)
        .values({
          fullName: sender.name ?? null,
          phone: sender.phone ?? null,
          waUserId: sender.waUserId ?? null,
          source: from ? 'meta_ad' : 'whatsapp',
          adId: from?.id ?? null,
          simulated: from?.simulated ?? false,
          ctwaClid: about.referral?.ctwaClid ?? null,
          firstMessageAt: now,
        })
        .returning({ id: lead.id });
      leadId = made?.id ?? null;
    }
  }
  const [chat] = await tx
    .insert(conversation)
    .values({
      waUserId: sender.waUserId ?? null,
      phone: sender.phone ?? null,
      displayName: sender.name ?? null,
      clientId: person?.id ?? null,
      leadId,
      lastMessageAt: now,
    })
    .returning();
  if (!chat) throw new Error('The chat could not be started.');
  return {
    id: chat.id,
    waUserId: chat.waUserId,
    phone: chat.phone,
    displayName: chat.displayName,
    clientId: chat.clientId,
    leadId: chat.leadId,
    state: chat.state,
    step: null,
    isNew: true,
  };
}

/** A chat by its ID, as the forms and replies need it. */
export async function chatById(db: Db | Tx, id: string): Promise<Chat | null> {
  const [found] = await db.select().from(conversation).where(eq(conversation.id, id)).limit(1);
  if (!found) return null;
  return {
    id: found.id,
    waUserId: found.waUserId,
    phone: found.phone,
    displayName: found.displayName,
    clientId: found.clientId,
    leadId: found.leadId,
    state: found.state,
    step: (found.step as Step | null) ?? null,
    isNew: false,
  };
}

export async function activeBranches(db: Db | Tx) {
  return db
    .select({
      id: branch.id,
      slug: branch.slug,
      name: branch.name,
      address: branch.address,
      latitude: branch.latitude,
      longitude: branch.longitude,
    })
    .from(branch)
    .where(eq(branch.active, true))
    .orderBy(asc(branch.sortOrder));
}

/** The client's next booked visits, soonest first. */
export async function upcomingVisits(db: Db | Tx, clientId: string, now: Date, limit = 8) {
  const rows = await db
    .select({
      id: appointment.id,
      startsAt: appointment.startsAt,
      bookedAt: appointment.createdAt,
      branchId: appointment.branchId,
      branchName: branch.name,
      serviceId: appointment.serviceId,
      serviceName: service.name,
      staffId: appointment.staffId,
      staffName: staff.fullName,
    })
    .from(appointment)
    .innerJoin(service, eq(service.id, appointment.serviceId))
    .innerJoin(staff, eq(staff.id, appointment.staffId))
    .innerJoin(branch, eq(branch.id, appointment.branchId))
    .where(
      and(
        eq(appointment.clientId, clientId),
        eq(appointment.status, 'booked'),
        gte(appointment.startsAt, now),
      ),
    )
    .orderBy(asc(appointment.startsAt))
    .limit(limit);
  return rows.map((row) => ({
    ...row,
    day: istDay(row.startsAt),
    startMin: istMinutes(row.startsAt),
  }));
}

/** What the client holds, as the greeting says it: sessions left per service, soonest last day. */
export async function walletWords(db: Db | Tx, clientId: string, today: string) {
  const packages = await walletOf(db, clientId, today);
  const left = new Map<string, number>();
  let expiresOn: string | null = null;
  for (const pack of packages) {
    for (const line of pack.lines) {
      if (!line.bookable || line.left <= 0) continue;
      left.set(line.name, (left.get(line.name) ?? 0) + line.left);
      if (!expiresOn || pack.expiresOn < expiresOn) expiresOn = pack.expiresOn;
    }
  }
  return { sessions: [...left].map(([name, count]) => ({ name, left: count })), expiresOn };
}

/** Everything the assistant needs to answer one message. */
export async function contextFor(db: Db | Tx, chat: Chat, now: Date): Promise<BotContext> {
  const today = istDay(now);
  const settings = await loadSettings(db);
  const branches = await activeBranches(db);
  const services = await db
    .select({
      key: service.key,
      name: service.name,
      pricePaise: service.pricePaise,
      bookable: service.bookable,
    })
    .from(service)
    .where(eq(service.active, true))
    .orderBy(asc(service.sortOrder));

  let known: BotContext['client'] = null;
  if (chat.clientId) {
    const [person] = await db
      .select({ fullName: client.fullName })
      .from(client)
      .where(eq(client.id, chat.clientId))
      .limit(1);
    const visits = await upcomingVisits(db, chat.clientId, now);
    const next = visits[0];
    known = {
      firstName: first(person?.fullName),
      wallet: await walletWords(db, chat.clientId, today),
      next: next
        ? {
            day: next.day,
            startMin: next.startMin,
            serviceName: next.serviceName,
            staffName: next.staffName,
          }
        : null,
      upcoming: visits.length,
    };
  }
  let answers: BotContext['lead'] = null;
  if (!known && chat.leadId) {
    const [asked] = await db
      .select({
        wants: lead.wants,
        branchId: lead.branchId,
        howSoon: lead.howSoon,
        beenBefore: lead.beenBefore,
      })
      .from(lead)
      .where(eq(lead.id, chat.leadId))
      .limit(1);
    answers = asked ?? null;
  }
  return {
    today,
    displayName: chat.displayName,
    client: known,
    lead: answers,
    step: chat.step,
    branches,
    services,
    settings,
  };
}
