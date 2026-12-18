'use server';

import { z } from 'zod';
import { appDb } from '@/db';
import { atIst, clockOf, isDay, relativeDay, istDay } from '@/lib/ist';
import { rupees } from '@/lib/money';
import type { Result } from '@/lib/result';
import { UserError } from '@/lib/result';
import { assertCan, attempt, inBranch } from '@/modules/access';
import { walletOf } from '@/modules/packages';
import { bookVisit, cancelVisit, moveVisit, stepVisit } from './booking';
import { freeTimes, type FreeTimes } from './queries';

const id = z.uuid();
const day = z.string().refine(isDay);
const minute = z.number().int().min(0).max(1439);

const STEP_DONE = {
  arrive: 'Checked in.',
  start: 'Session started.',
  finish: 'Session finished.',
  no_show: 'Marked as did not come.',
} as const;

/** Check in, start, finish, or mark a no-show. */
export async function stepVisitAction(appointmentId: string, step: string): Promise<Result> {
  return attempt(async (actor) => {
    const parsed = z.enum(['arrive', 'start', 'finish', 'no_show']).parse(step);
    await stepVisit(appDb(), actor, { appointmentId: id.parse(appointmentId), step: parsed });
    return STEP_DONE[parsed];
  });
}

export async function cancelVisitAction(appointmentId: string): Promise<Result> {
  return attempt(async (actor) => {
    const outcome = await cancelVisit(appDb(), actor, { appointmentId: id.parse(appointmentId) });
    const session = outcome.credit === 'release' ? ' The session is back in their package.' : '';
    const fee = outcome.feePaise > 0 ? ` A late fee of ${rupees(outcome.feePaise)} was added.` : '';
    return `Visit cancelled.${session}${fee}`;
  });
}

export interface BookingChoices {
  people: FreeTimes[];
  /** What this booking would use, in words. */
  cover: string;
}

/**
 * For the booking form: who is free when, for one service on one day, and what the visit would
 * use (a session from a package, or a payment on the day).
 */
export async function bookingChoicesAction(input: {
  branchId: string;
  serviceId: string;
  day: string;
  clientId?: string;
  ignoreAppointmentId?: string;
}): Promise<Result<BookingChoices>> {
  return attempt(async (_actor, user) => {
    const ask = z
      .object({
        branchId: id,
        serviceId: id,
        day,
        clientId: id.optional(),
        ignoreAppointmentId: id.optional(),
      })
      .parse(input);
    assertCan(user, 'visits.book');
    if (!inBranch(user, ask.branchId)) throw new UserError('That branch is not one of yours.');
    const now = new Date();
    // The desk may book a walk-in for the hour that has just begun.
    const notBefore = new Date(now.getTime() - 45 * 60_000);
    const people = await freeTimes(appDb(), { ...ask, notBefore }, now);
    let cover = '';
    if (ask.clientId) {
      const wallet = await walletOf(appDb(), ask.clientId, ask.day);
      const pack = wallet.find(
        (item) =>
          item.startsOn <= ask.day &&
          item.lines.some((line) => line.serviceId === ask.serviceId && line.left > 0),
      );
      const line = pack?.lines.find((item) => item.serviceId === ask.serviceId);
      cover =
        pack && line
          ? `Uses 1 of ${line.left} sessions left in "${pack.name}".`
          : 'No package covers this. It is paid for on the day.';
    }
    return { data: { people, cover } };
  });
}

const booking = z.object({
  clientId: id,
  branchId: id,
  staffId: id,
  serviceId: id,
  day,
  startMin: minute,
});

export async function bookVisitAction(input: z.input<typeof booking>): Promise<Result> {
  return attempt(async (actor) => {
    const ask = booking.parse(input);
    const booked = await bookVisit(appDb(), actor, {
      clientId: ask.clientId,
      branchId: ask.branchId,
      staffId: ask.staffId,
      serviceId: ask.serviceId,
      startsAt: atIst(ask.day, ask.startMin),
      source: 'desk',
    });
    const when = `${relativeDay(ask.day, istDay(new Date())).toLowerCase()} at ${clockOf(ask.startMin)}`;
    return booked.fromPackage
      ? `Booked for ${when}. One session is kept from their package.`
      : `Booked for ${when}. ${rupees(booked.pricePaise)} to pay on the day.`;
  });
}

const move = z.object({ appointmentId: id, staffId: id, day, startMin: minute });

export async function moveVisitAction(input: z.input<typeof move>): Promise<Result> {
  return attempt(async (actor) => {
    const ask = move.parse(input);
    const moved = await moveVisit(appDb(), actor, {
      appointmentId: ask.appointmentId,
      staffId: ask.staffId,
      startsAt: atIst(ask.day, ask.startMin),
    });
    const when = `${relativeDay(ask.day, istDay(new Date())).toLowerCase()} at ${clockOf(ask.startMin)}`;
    return moved.feePaise > 0
      ? `Moved to ${when}. A late fee of ${rupees(moved.feePaise)} was added.`
      : `Moved to ${when}.`;
  });
}
