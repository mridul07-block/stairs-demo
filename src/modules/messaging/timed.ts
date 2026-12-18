import 'server-only';
import { and, desc, eq, isNotNull, ne, or } from 'drizzle-orm';
import type { Db } from '@/db';
import { appointment, client, conversation } from '@/db/schema';
import { dateLabel, istDay } from '@/lib/ist';
import { walletOf } from '@/modules/packages';
import { insideWindow, say } from './chat';
import { SIM, upcomingVisits } from './people';
import { timedMessage, type TemplateKey } from './templates';
import { first, inSentence, sessionsWords, whenWords } from './texts';

/**
 * The messages we send on our own: a reminder, "2 sessions left", "your package ends soon",
 * "we have not seen you", and the owner's evening summary. What each one says is worked out here
 * at the moment of sending, from what is true then.
 */

/** The owner's chat in the in-app phone, so the evening summary can be shown without a real one. */
export const OWNER_SIM = `${SIM}owner`;

export interface ClientChat {
  chatId: string;
  clientId: string;
}

/** Every open chat that belongs to a client: the only people a timed message can reach. */
export async function clientChats(db: Db): Promise<ClientChat[]> {
  const rows = await db
    .select({ chatId: conversation.id, clientId: conversation.clientId })
    .from(conversation)
    .where(and(isNotNull(conversation.clientId), ne(conversation.state, 'closed')));
  return rows.flatMap((row) =>
    row.clientId ? [{ chatId: row.chatId, clientId: row.clientId }] : [],
  );
}

/** The chats the evening summary goes to: the owner's number, and the in-app phone's owner. */
export async function ownerChats(db: Db, ownerPhone: string | undefined): Promise<string[]> {
  const rows = await db
    .select({ id: conversation.id })
    .from(conversation)
    .where(
      or(
        eq(conversation.waUserId, OWNER_SIM),
        ...(ownerPhone ? [eq(conversation.phone, `+${ownerPhone}`)] : []),
      ),
    );
  return rows.map((row) => row.id);
}

export type Nudge =
  | { kind: 'visit_reminder'; appointmentId: string }
  | { kind: 'sessions_low'; packageId: string; serviceId: string }
  | { kind: 'package_ending'; packageId: string }
  | { kind: 'missed_you' };

/** What is true for one client right now, for the planner and for the messages themselves. */
export async function clientState(db: Db, clientId: string, now: Date) {
  const today = istDay(now);
  const [person] = await db
    .select({ fullName: client.fullName })
    .from(client)
    .where(eq(client.id, clientId))
    .limit(1);
  const [last] = await db
    .select({ startsAt: appointment.startsAt })
    .from(appointment)
    .where(and(eq(appointment.clientId, clientId), eq(appointment.status, 'done')))
    .orderBy(desc(appointment.startsAt))
    .limit(1);
  return {
    today,
    firstName: first(person?.fullName) || 'there',
    packages: await walletOf(db, clientId, today),
    visits: await upcomingVisits(db, clientId, now, 20),
    lastVisitDay: last ? istDay(last.startsAt) : null,
  };
}

/** The values for one message, or null when it is no longer true and should not be sent. */
export async function nudgeValues(
  db: Db,
  clientId: string,
  nudge: Nudge,
  now: Date,
): Promise<string[] | null> {
  const state = await clientState(db, clientId, now);
  const leftIn = (lines: { name: string; left: number; bookable: boolean }[]) =>
    sessionsWords(lines.filter((line) => line.bookable).map(({ name, left }) => ({ name, left })));
  switch (nudge.kind) {
    case 'visit_reminder': {
      const visit = state.visits.find((item) => item.id === nudge.appointmentId);
      if (!visit) return null;
      return [
        state.firstName,
        inSentence(visit.serviceName),
        visit.branchName,
        whenWords(visit.day, visit.startMin, state.today),
        first(visit.staffName) || visit.staffName,
      ];
    }
    case 'sessions_low': {
      const pack = state.packages.find((item) => item.id === nudge.packageId);
      const line = pack?.lines.find((item) => item.serviceId === nudge.serviceId);
      if (!line || line.left <= 0) return null;
      return [state.firstName, leftIn([line])];
    }
    case 'package_ending': {
      const pack = state.packages.find((item) => item.id === nudge.packageId);
      const words = pack ? leftIn(pack.lines) : '';
      if (!pack || !words) return null;
      return [state.firstName, dateLabel(pack.expiresOn, state.today), words];
    }
    case 'missed_you': {
      const words = leftIn(state.packages.flatMap((pack) => pack.lines));
      if (!words || state.visits.length > 0) return null;
      return [state.firstName, words];
    }
  }
}

/** Says one timed message in a chat: plain text inside the 24 hours, the template outside. */
export async function sendTimed(
  db: Db,
  chatId: string,
  key: TemplateKey,
  values: readonly string[],
  now = new Date(),
): Promise<void> {
  const [chat] = await db
    .select({ lastInboundAt: conversation.lastInboundAt })
    .from(conversation)
    .where(eq(conversation.id, chatId))
    .limit(1);
  if (!chat) return;
  await say(db, chatId, [timedMessage(key, values, insideWindow(chat.lastInboundAt, now))], now);
}
