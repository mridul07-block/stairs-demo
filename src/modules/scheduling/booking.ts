import 'server-only';
import { and, eq, gt, lt, lte, ne, sql } from 'drizzle-orm';
import { PG, pgCode, type Db, type Tx } from '@/db';
import {
  appointment,
  client,
  clientPackage,
  leave,
  roster,
  service,
  slotHold,
  staff,
  staffBranch,
  staffService,
} from '@/db/schema';
import { addDays, dayRange, istDay, istMinutes, weekdayOf } from '@/lib/ist';
import { UserError } from '@/lib/result';
import { actorStaffId, assertActor, type Actor } from '@/modules/access';
import { audit } from '@/modules/audit';
import { leadReached } from '@/modules/leads';
import {
  addFee,
  cancelOutcome,
  holdCredit,
  lockPackageFor,
  noShowOutcome,
  releaseCredit,
  spendCredit,
  type Outcome,
} from '@/modules/packages';
import { loadSettings, type Settings } from '@/modules/settings';
import { insideWindows } from './slots';
import type { Step } from './status';

/**
 * The one path every booking takes, whether the front desk makes it or a client does on
 * WhatsApp (project rule 7). Each function checks who is asking, then does its work in a single
 * transaction: the visit, the session held or given back, any fee, and one audit line.
 *
 * Locks are always taken in the same order, so two people can never block each other for good:
 * the client's packages, then the person being booked, then the visit itself.
 */

const PROBLEMS = {
  taken: 'That time has just been taken. Please choose another.',
  closed: 'That time is outside their working hours.',
  past: 'That time has already passed.',
  too_far: 'That day is too far ahead to book yet.',
  off_grid: 'Visits cannot start at that minute.',
  not_found: 'That could not be found. It may have been changed by someone else.',
  wrong_state: 'That visit has moved on, so this can no longer be done.',
  not_offered: 'That person does not give that service at this branch.',
  package_ends: 'Their package ends before that day. Choose an earlier day.',
  not_yet: 'That visit has not started yet.',
  not_yours: 'That visit is with someone else.',
} as const;

export type BookingProblem = keyof typeof PROBLEMS;

/** Something a person can fix by choosing differently. The message is safe to show them. */
export class BookingError extends UserError {
  override name = 'BookingError';
  constructor(readonly problem: BookingProblem) {
    super(PROBLEMS[problem]);
  }
}

/** How far ahead the desk may book. Clients are held to the "days ahead" setting. */
const STAFF_DAYS_AHEAD = 120;

async function lockPerson(tx: Tx, staffId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${staffId}, 0))`);
}

interface SlotAsk {
  staffId: string;
  branchId: string;
  serviceId: string;
  startsAt: Date;
  /** A client booking for themself is held to tighter limits than the desk. */
  byClient: boolean;
  /** When moving a visit, its own old time does not block the new one. */
  ignoreAppointmentId?: string;
  /** This holder's own kept time does not block it. */
  holder?: string;
}

/**
 * Checks that a visit may start then, with that person, and locks that person's calendar until
 * the transaction ends. Returns what the booking needs to know.
 */
async function checkSlot(tx: Tx, ask: SlotAsk, settings: Settings, now: Date) {
  const [offered] = await tx
    .select({
      durationMin: service.durationMin,
      pricePaise: service.pricePaise,
      senior: staff.senior,
    })
    .from(staffService)
    .innerJoin(service, eq(service.id, staffService.serviceId))
    .innerJoin(staff, eq(staff.id, staffService.staffId))
    .innerJoin(
      staffBranch,
      and(eq(staffBranch.staffId, staff.id), eq(staffBranch.branchId, ask.branchId)),
    )
    .where(
      and(
        eq(staffService.staffId, ask.staffId),
        eq(staffService.serviceId, ask.serviceId),
        eq(service.active, true),
        eq(service.bookable, true),
        eq(staff.active, true),
      ),
    )
    .limit(1);
  if (!offered) throw new BookingError('not_offered');

  const startMin = istMinutes(ask.startsAt);
  const whole = ask.startsAt.getTime() % 60_000 === 0;
  if (!whole || startMin % settings['booking.grid_minutes'] !== 0) {
    throw new BookingError('off_grid');
  }
  const day = istDay(ask.startsAt);
  const today = istDay(now);
  if (ask.byClient ? ask.startsAt.getTime() <= now.getTime() : day < today) {
    throw new BookingError('past');
  }
  const limit = ask.byClient ? settings['booking.days_ahead'] : STAFF_DAYS_AHEAD;
  if (day > addDays(today, limit)) throw new BookingError('too_far');

  const endsAt = new Date(ask.startsAt.getTime() + offered.durationMin * 60_000);
  const visit = { startMin, endMin: startMin + offered.durationMin };
  const windows = await tx
    .select({ startMin: roster.startMin, endMin: roster.endMin })
    .from(roster)
    .where(
      and(
        eq(roster.staffId, ask.staffId),
        eq(roster.branchId, ask.branchId),
        eq(roster.weekday, weekdayOf(day)),
      ),
    );
  if (!insideWindows(windows, visit)) throw new BookingError('closed');
  const [away] = await tx
    .select({ id: leave.id })
    .from(leave)
    .where(
      and(
        eq(leave.staffId, ask.staffId),
        lt(leave.startsAt, endsAt),
        gt(leave.endsAt, ask.startsAt),
      ),
    )
    .limit(1);
  if (away) throw new BookingError('closed');

  await lockPerson(tx, ask.staffId);
  await tx
    .delete(slotHold)
    .where(and(eq(slotHold.staffId, ask.staffId), lte(slotHold.expiresAt, now)));
  const [held] = await tx
    .select({ id: slotHold.id })
    .from(slotHold)
    .where(
      and(
        eq(slotHold.staffId, ask.staffId),
        lt(slotHold.startsAt, endsAt),
        gt(slotHold.endsAt, ask.startsAt),
        ask.holder ? ne(slotHold.holder, ask.holder) : undefined,
      ),
    )
    .limit(1);
  if (held) throw new BookingError('taken');
  const [clash] = await tx
    .select({ id: appointment.id })
    .from(appointment)
    .where(
      and(
        eq(appointment.staffId, ask.staffId),
        ne(appointment.status, 'cancelled'),
        lt(appointment.startsAt, endsAt),
        gt(appointment.endsAt, ask.startsAt),
        ask.ignoreAppointmentId ? ne(appointment.id, ask.ignoreAppointmentId) : undefined,
      ),
    )
    .limit(1);
  if (clash) throw new BookingError('taken');
  return { endsAt, pricePaise: offered.pricePaise, senior: offered.senior };
}

/** The database's own "no double booking" rule is the last word; it reads as "taken". */
async function orTaken<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error) {
    if (pgCode(error) === PG.overlap) throw new BookingError('taken');
    throw error;
  }
}

export interface BookInput {
  clientId: string;
  branchId: string;
  staffId: string;
  serviceId: string;
  startsAt: Date;
  source: 'desk' | 'whatsapp';
  /** A time this person kept while filling in the WhatsApp form; it is given up on booking. */
  holder?: string;
}

export interface Booked {
  id: string;
  endsAt: Date;
  /** True when a session from a package was kept for it. Otherwise it is paid for on the day. */
  fromPackage: boolean;
  pricePaise: number;
  firstVisit: boolean;
}

export async function bookVisit(
  db: Db,
  actor: Actor,
  input: BookInput,
  now = new Date(),
): Promise<Booked> {
  assertActor(actor, 'visits.book', { branchId: input.branchId, clientId: input.clientId });
  const settings = await loadSettings(db);
  return orTaken(() =>
    db.transaction(async (tx) => {
      const [person] = await tx
        .select({ id: client.id })
        .from(client)
        .where(eq(client.id, input.clientId))
        .limit(1);
      if (!person) throw new BookingError('not_found');
      const clientPackageId = await lockPackageFor(tx, {
        clientId: input.clientId,
        serviceId: input.serviceId,
        day: istDay(input.startsAt),
      });
      const slot = await checkSlot(
        tx,
        { ...input, byClient: actor.kind === 'client' },
        settings,
        now,
      );
      const [earlier] = await tx
        .select({ id: appointment.id })
        .from(appointment)
        .where(and(eq(appointment.clientId, input.clientId), ne(appointment.status, 'cancelled')))
        .limit(1);
      const firstVisit = !earlier;
      const [row] = await tx
        .insert(appointment)
        .values({
          branchId: input.branchId,
          staffId: input.staffId,
          clientId: input.clientId,
          serviceId: input.serviceId,
          startsAt: input.startsAt,
          endsAt: slot.endsAt,
          source: input.source,
          firstVisit,
          clientPackageId,
          pricePaise: slot.pricePaise,
          createdBy: actorStaffId(actor),
        })
        .returning({ id: appointment.id });
      if (!row) throw new BookingError('not_found');
      if (clientPackageId) {
        await holdCredit(tx, {
          clientPackageId,
          serviceId: input.serviceId,
          appointmentId: row.id,
          actorStaffId: actorStaffId(actor),
        });
      }
      if (input.holder) await tx.delete(slotHold).where(eq(slotHold.holder, input.holder));
      await leadReached(tx, input.clientId, 'booked');
      await audit(tx, actor, 'visit.book', 'appointment', row.id, {
        staffId: input.staffId,
        startsAt: input.startsAt.toISOString(),
        source: input.source,
        fromPackage: clientPackageId !== null,
      });
      return {
        id: row.id,
        endsAt: slot.endsAt,
        fromPackage: clientPackageId !== null,
        pricePaise: slot.pricePaise,
        firstVisit,
      };
    }),
  );
}

/**
 * Keeps a time for a few minutes while someone finishes the WhatsApp form, so the time they are
 * looking at cannot vanish under them. A holder has one kept time; choosing again moves it.
 */
export async function keepSlot(
  db: Db,
  input: {
    staffId: string;
    branchId: string;
    serviceId: string;
    startsAt: Date;
    holder: string;
    /** When the time is for moving a visit: its own old time does not block the new one. */
    ignoreAppointmentId?: string;
  },
  now = new Date(),
): Promise<Date> {
  const settings = await loadSettings(db);
  return orTaken(() =>
    db.transaction(async (tx) => {
      const slot = await checkSlot(tx, { ...input, byClient: true }, settings, now);
      await tx.delete(slotHold).where(eq(slotHold.holder, input.holder));
      const expiresAt = new Date(now.getTime() + settings['booking.hold_minutes'] * 60_000);
      await tx.insert(slotHold).values({
        staffId: input.staffId,
        branchId: input.branchId,
        startsAt: input.startsAt,
        endsAt: slot.endsAt,
        expiresAt,
        holder: input.holder,
      });
      return expiresAt;
    }),
  );
}

/** A visit as the rules need it, locked until the transaction ends. */
async function lockVisit(tx: Tx, appointmentId: string) {
  const [row] = await tx
    .select()
    .from(appointment)
    .where(eq(appointment.id, appointmentId))
    .limit(1)
    .for('update');
  if (!row) throw new BookingError('not_found');
  const [person] = await tx
    .select({ senior: staff.senior })
    .from(staff)
    .where(eq(staff.id, row.staffId))
    .limit(1);
  return { ...row, senior: person?.senior ?? false };
}

type LockedVisit = Awaited<ReturnType<typeof lockVisit>>;

/** Gives the held session back or spends it, and adds the fee, as the outcome says. */
async function settle(
  tx: Tx,
  actor: Actor,
  visit: LockedVisit,
  outcome: Outcome,
  kind: 'late_cancel' | 'no_show',
): Promise<void> {
  if (visit.clientPackageId && outcome.credit !== 'none') {
    const line = {
      clientPackageId: visit.clientPackageId,
      serviceId: visit.serviceId,
      appointmentId: visit.id,
      actorStaffId: actorStaffId(actor),
    };
    if (outcome.credit === 'release') await releaseCredit(tx, line);
    else await spendCredit(tx, line);
  }
  await addFee(tx, {
    clientId: visit.clientId,
    branchId: visit.branchId,
    appointmentId: visit.id,
    kind,
    amountPaise: outcome.feePaise,
  });
}

/**
 * What cancelling or moving this visit right now would cost, so the person is told before they
 * confirm. Reads only.
 */
export async function changeCost(
  db: Db | Tx,
  appointmentId: string,
  now = new Date(),
): Promise<Outcome | null> {
  const [row] = await db
    .select({
      startsAt: appointment.startsAt,
      clientPackageId: appointment.clientPackageId,
      status: appointment.status,
      senior: staff.senior,
    })
    .from(appointment)
    .innerJoin(staff, eq(staff.id, appointment.staffId))
    .where(eq(appointment.id, appointmentId))
    .limit(1);
  if (!row || !['booked', 'arrived'].includes(row.status)) return null;
  return cancelOutcome({
    startsAt: row.startsAt,
    now,
    senior: row.senior,
    hasPackage: row.clientPackageId !== null,
    settings: await loadSettings(db),
  });
}

export async function cancelVisit(
  db: Db,
  actor: Actor,
  input: { appointmentId: string; reason?: string },
  now = new Date(),
): Promise<Outcome> {
  const settings = await loadSettings(db);
  return db.transaction(async (tx) => {
    const visit = await lockVisit(tx, input.appointmentId);
    assertActor(actor, 'visits.cancel', { branchId: visit.branchId, clientId: visit.clientId });
    if (visit.status !== 'booked' && visit.status !== 'arrived') {
      throw new BookingError('wrong_state');
    }
    const outcome = cancelOutcome({
      startsAt: visit.startsAt,
      now,
      senior: visit.senior,
      hasPackage: visit.clientPackageId !== null,
      settings,
    });
    await tx
      .update(appointment)
      .set({ status: 'cancelled', cancelledAt: now })
      .where(eq(appointment.id, visit.id));
    await settle(tx, actor, visit, outcome, 'late_cancel');
    await audit(tx, actor, 'visit.cancel', 'appointment', visit.id, {
      late: outcome.late,
      feePaise: outcome.feePaise,
      credit: outcome.credit,
      reason: input.reason ?? null,
    });
    return outcome;
  });
}

/**
 * Moves a visit to another time or person. The session it holds stays held. Moving inside the
 * notice period brings the same fee as cancelling late.
 */
export async function moveVisit(
  db: Db,
  actor: Actor,
  input: { appointmentId: string; staffId: string; startsAt: Date; holder?: string },
  now = new Date(),
): Promise<Outcome & { endsAt: Date }> {
  const settings = await loadSettings(db);
  return orTaken(() =>
    db.transaction(async (tx) => {
      const visit = await lockVisit(tx, input.appointmentId);
      assertActor(actor, 'visits.book', { branchId: visit.branchId, clientId: visit.clientId });
      if (visit.status !== 'booked') throw new BookingError('wrong_state');
      if (visit.clientPackageId) {
        const [bought] = await tx
          .select({ expiresOn: clientPackage.expiresOn })
          .from(clientPackage)
          .where(eq(clientPackage.id, visit.clientPackageId))
          .limit(1);
        if (bought && bought.expiresOn < istDay(input.startsAt)) {
          throw new BookingError('package_ends');
        }
      }
      const slot = await checkSlot(
        tx,
        {
          staffId: input.staffId,
          branchId: visit.branchId,
          serviceId: visit.serviceId,
          startsAt: input.startsAt,
          byClient: actor.kind === 'client',
          ignoreAppointmentId: visit.id,
          holder: input.holder,
        },
        settings,
        now,
      );
      const outcome = cancelOutcome({
        startsAt: visit.startsAt,
        now,
        senior: visit.senior,
        hasPackage: visit.clientPackageId !== null,
        settings,
      });
      await tx
        .update(appointment)
        .set({ staffId: input.staffId, startsAt: input.startsAt, endsAt: slot.endsAt })
        .where(eq(appointment.id, visit.id));
      await addFee(tx, {
        clientId: visit.clientId,
        branchId: visit.branchId,
        appointmentId: visit.id,
        kind: 'late_cancel',
        amountPaise: outcome.feePaise,
      });
      if (input.holder) await tx.delete(slotHold).where(eq(slotHold.holder, input.holder));
      await audit(tx, actor, 'visit.move', 'appointment', visit.id, {
        from: visit.startsAt.toISOString(),
        to: input.startsAt.toISOString(),
        fromStaffId: visit.staffId,
        toStaffId: input.staffId,
        late: outcome.late,
        feePaise: outcome.feePaise,
      });
      // The session stays held, so nothing changes in the wallet.
      return { ...outcome, credit: 'none' as const, endsAt: slot.endsAt };
    }),
  );
}

const FROM: Record<Step, readonly string[]> = {
  arrive: ['booked'],
  start: ['booked', 'arrived'],
  finish: ['booked', 'arrived', 'in_session'],
  no_show: ['booked'],
};

/**
 * Tells open calendars that something shown with this visit has changed although the visit
 * itself has not: the client has just sent their form, for one. Writing the row is enough,
 * because the database gives every written visit the next change number.
 */
export async function markVisitChanged(tx: Tx, visitId: string): Promise<void> {
  await tx.update(appointment).set({ changeNo: 0 }).where(eq(appointment.id, visitId));
}

/** Check in, start, finish, or mark that the client did not come. */
export async function stepVisit(
  db: Db,
  actor: Actor,
  input: { appointmentId: string; step: Step },
  now = new Date(),
): Promise<void> {
  const settings = await loadSettings(db);
  await db.transaction(async (tx) => {
    const visit = await lockVisit(tx, input.appointmentId);
    assertActor(actor, 'visits.step', { branchId: visit.branchId });
    if (
      actor.kind === 'staff' &&
      (actor.user.role === 'physio' || actor.user.role === 'coach') &&
      visit.staffId !== actor.user.staff.id
    ) {
      throw new BookingError('not_yours');
    }
    if (!FROM[input.step].includes(visit.status)) throw new BookingError('wrong_state');
    // Nobody is checked in for a visit on another day, or marked absent before it has begun.
    const [, dayEnd] = dayRange(istDay(now));
    if (visit.startsAt.getTime() >= dayEnd.getTime()) throw new BookingError('not_yet');
    if (input.step === 'no_show' && visit.startsAt.getTime() > now.getTime()) {
      throw new BookingError('not_yet');
    }

    const arrivedAt = visit.arrivedAt ?? now;
    const startedAt = visit.startedAt ?? now;
    if (input.step === 'arrive') {
      await tx
        .update(appointment)
        .set({ status: 'arrived', arrivedAt })
        .where(eq(appointment.id, visit.id));
    } else if (input.step === 'start') {
      await tx
        .update(appointment)
        .set({ status: 'in_session', arrivedAt, startedAt })
        .where(eq(appointment.id, visit.id));
    } else if (input.step === 'finish') {
      await tx
        .update(appointment)
        .set({ status: 'done', arrivedAt, startedAt, finishedAt: now })
        .where(eq(appointment.id, visit.id));
      if (visit.clientPackageId) {
        await spendCredit(tx, {
          clientPackageId: visit.clientPackageId,
          serviceId: visit.serviceId,
          appointmentId: visit.id,
          actorStaffId: actorStaffId(actor),
        });
      }
      await leadReached(tx, visit.clientId, 'came_in');
    } else {
      await tx.update(appointment).set({ status: 'no_show' }).where(eq(appointment.id, visit.id));
      const outcome = noShowOutcome({ hasPackage: visit.clientPackageId !== null, settings });
      await settle(tx, actor, visit, outcome, 'no_show');
    }
    await audit(tx, actor, `visit.${input.step}`, 'appointment', visit.id);
  });
}
