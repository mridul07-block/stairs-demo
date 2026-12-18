import 'server-only';
import type { Db } from '@/db';
import { serverEnv } from '@/lib/env';
import { addDays, atIst, daysBetween, istDay, istHour } from '@/lib/ist';
import {
  clientChats,
  clientState,
  daySummary,
  nudgeValues,
  ownerChats,
  sendTimed,
  summaryValues,
  type Nudge,
} from '@/modules/messaging';
import { loadSettings, type Settings } from '@/modules/settings';
import { playDay } from './play-day';
import { claimDue, enqueue, markDone, markFailed, type Claimed } from './queue';

/**
 * The timed messages. `tick` is called on a schedule (and by the "Send now" button): it first
 * works out what has become due and queues it once, then sends what is queued. Run it as often
 * as you like; nothing is ever sent twice.
 */

type Hours = Pick<Settings, 'messages.from_hour' | 'messages.until_hour'>;

/** When a client may be messaged: now if it is daytime, otherwise the next morning. */
export function nextSendTime(now: Date, settings: Hours): Date {
  const hour = istHour(now);
  const from = settings['messages.from_hour'];
  const until = settings['messages.until_hour'];
  if (hour >= from && hour < until) return now;
  const today = istDay(now);
  return atIst(hour < from ? today : addDays(today, 1), from * 60);
}

interface NudgeJob {
  chatId: string;
  clientId: string;
  nudge: Nudge;
}

/** Looks at every client we can reach and queues what has become due. Returns how many. */
export async function planTimed(db: Db, now = new Date()): Promise<number> {
  const settings = await loadSettings(db);
  const runAt = nextSendTime(now, settings);
  let queued = 0;
  const add = async (key: string, payload: NudgeJob, at = runAt) => {
    if (await enqueue(db, { kind: 'nudge', key, payload: { ...payload }, runAt: at })) queued += 1;
  };

  for (const chat of await clientChats(db)) {
    const state = await clientState(db, chat.clientId, now);
    const within = settings['messages.reminder_hours'] * 3_600_000;
    for (const visit of state.visits) {
      const away = visit.startsAt.getTime() - now.getTime();
      const dueAt = visit.startsAt.getTime() - within;
      // Not for a visit booked inside the reminder time: they have just chosen it themselves.
      if (away > within || visit.bookedAt.getTime() > dueAt) continue;
      if (runAt.getTime() >= visit.startsAt.getTime()) continue;
      await add(`reminder:${visit.id}:${String(visit.startsAt.getTime())}`, {
        ...chat,
        nudge: { kind: 'visit_reminder', appointmentId: visit.id },
      });
    }

    // At most one of these three per look, the most pressing first.
    const ending = state.packages.find(
      (pack) =>
        daysBetween(state.today, pack.expiresOn) <= settings['packages.ending_soon_days'] &&
        pack.lines.some((line) => line.bookable && line.left > 0),
    );
    if (ending) {
      await add(`ending:${ending.id}`, {
        ...chat,
        nudge: { kind: 'package_ending', packageId: ending.id },
      });
      continue;
    }
    const low = state.packages
      .flatMap((pack) => pack.lines.map((line) => ({ pack, line })))
      .find(
        ({ line }) =>
          line.bookable &&
          line.left > 0 &&
          line.left < line.total &&
          line.left <= settings['messages.low_sessions'],
      );
    if (low) {
      await add(`low:${low.pack.id}:${low.line.serviceId}:${String(low.line.left)}`, {
        ...chat,
        nudge: { kind: 'sessions_low', packageId: low.pack.id, serviceId: low.line.serviceId },
      });
      continue;
    }
    const hasSessions = state.packages.some((pack) =>
      pack.lines.some((line) => line.bookable && line.left > 0),
    );
    if (
      hasSessions &&
      state.visits.length === 0 &&
      state.lastVisitDay !== null &&
      daysBetween(state.lastVisitDay, state.today) >= settings['clients.quiet_days']
    ) {
      await add(`quiet:${chat.clientId}:${state.today.slice(0, 7)}`, {
        ...chat,
        nudge: { kind: 'missed_you' },
      });
    }
  }

  if (istHour(now) >= settings['messages.summary_hour']) {
    const day = istDay(now);
    if (await enqueue(db, { kind: 'summary', key: `summary:${day}`, payload: { day } }))
      queued += 1;
  }
  return queued;
}

async function runOne(db: Db, claimed: Claimed, now: Date): Promise<string | undefined> {
  if (claimed.kind === 'nudge') {
    const payload = claimed.payload as unknown as NudgeJob;
    const values = await nudgeValues(db, payload.clientId, payload.nudge, now);
    if (!values) return 'No longer true, so not sent.';
    await sendTimed(db, payload.chatId, payload.nudge.kind, values, now);
    return undefined;
  }
  if (claimed.kind === 'summary') {
    const day = typeof claimed.payload.day === 'string' ? claimed.payload.day : istDay(now);
    const chats = await ownerChats(db, serverEnv().WHATSAPP_OWNER_NUMBER);
    if (chats.length === 0) return 'No owner chat to send it to.';
    const values = summaryValues(await daySummary(db, day));
    for (const chatId of chats) await sendTimed(db, chatId, 'day_summary', values, now);
    return undefined;
  }
  return `Nothing knows how to do "${claimed.kind}".`;
}

/** Sends what is due. Returns how many were done and how many failed. */
export async function runDue(db: Db, now = new Date(), limit = 25) {
  let done = 0;
  let failed = 0;
  for (const claimed of await claimDue(db, now, limit)) {
    try {
      await markDone(db, claimed.id, await runOne(db, claimed, now));
      done += 1;
    } catch (error) {
      failed += 1;
      await markFailed(db, claimed, error instanceof Error ? error.message : 'failed', now);
    }
  }
  return { done, failed };
}

export async function tick(db: Db, now = new Date()) {
  // Demo only: play the front desk's part first, so the evening summary counts a finished day.
  const played = serverEnv().DEMO_PLAY_DAY === 'true' ? await playDay(db, now) : 0;
  const queued = await planTimed(db, now);
  return { queued, ...(await runDue(db, now)), played };
}
