import 'server-only';
import { and, asc, eq, gt, inArray, lt, sql } from 'drizzle-orm';
import { z } from 'zod';
import { PG, pgCode, type Db, type Tx } from '@/db';
import {
  appointment,
  branch,
  leave,
  roster,
  service,
  staff,
  staffBranch,
  staffService,
} from '@/db/schema';
import { addDays, isDay, istDay } from '@/lib/ist';
import { UserError } from '@/lib/result';
import { AccessDeniedError, assertActor, type Actor } from '@/modules/access';
import { audit } from '@/modules/audit';
import {
  hoursProblem,
  inTheWayWords,
  leaveSpan,
  leaveWords,
  strandedVisits,
  type Stretch,
} from './rules';

/**
 * Changes to branches, services, the team, weekly hours and time off. Each function checks who
 * is asking, does its work in one transaction and adds one line to the record of changes.
 *
 * Booked visits are never cancelled or moved by a change made here. When a change would leave a
 * booked visit without its person or its hours, the change is refused with a sentence that says
 * how many visits are in the way, and the person deals with them in the Calendar first.
 */

/** A visit that still has to happen: booked, arrived or under way. */
const LIVE = ['booked', 'arrived', 'in_session'] as const;

/** The roles a person can be added as here. An owner is made with the sign-in command. */
export const ADDABLE_ROLES = [
  'physio',
  'coach',
  'front_desk',
  'branch_manager',
  'marketing',
] as const;
/** The roles a branch manager may add or change. The rest is the owner's to decide. */
const MANAGER_MAY = ['physio', 'coach', 'front_desk'];

/**
 * The same lock the booking path takes on a person's calendar, so a change of hours and a
 * booking for the same person happen one after the other.
 */
async function lockPerson(tx: Tx, staffId: string): Promise<void> {
  await tx.execute(sql`select pg_advisory_xact_lock(hashtextextended(${staffId}, 0))`);
}

/**
 * Throws unless this actor may change a person who works in these branches. The owner may change
 * anyone. A branch manager may change only physios, coaches and front desk staff, and only when
 * every branch involved is one of their own.
 */
function assertMayManage(actor: Actor, role: string, branchIds: readonly string[]): void {
  assertActor(actor, 'team.edit');
  for (const branchId of branchIds) assertActor(actor, 'team.edit', { branchId });
  if (actor.kind !== 'staff' || actor.user.role === 'owner') return;
  if (branchIds.length === 0 || !MANAGER_MAY.includes(role)) {
    throw new AccessDeniedError('team.edit');
  }
}

/** The person's visits that still have to happen, soonest first. */
async function liveVisits(tx: Tx, staffId: string, now: Date) {
  return tx
    .select({
      id: appointment.id,
      branchId: appointment.branchId,
      serviceId: appointment.serviceId,
      startsAt: appointment.startsAt,
      endsAt: appointment.endsAt,
    })
    .from(appointment)
    .where(
      and(
        eq(appointment.staffId, staffId),
        inArray(appointment.status, [...LIVE]),
        gt(appointment.endsAt, now),
      ),
    )
    .orderBy(asc(appointment.startsAt));
}

function refuseIfInTheWay(visits: readonly { startsAt: Date }[]): void {
  if (visits.length > 0) throw new UserError(inTheWayWords(visits.map((visit) => visit.startsAt)));
}

function firstProblem(error: z.ZodError, fallback: string): UserError {
  const message = error.issues[0]?.message ?? '';
  // Zod's own sentences are for programmers; only the ones written here are shown.
  return new UserError(
    /^[A-Z].*\.$/.test(message) && !message.startsWith('Invalid') ? message : fallback,
  );
}

/* ---- Branches ---- */

export const branchSchema = z
  .object({
    id: z.uuid(),
    name: z.string().trim().min(2, 'Give the branch a name.').max(60, 'That name is too long.'),
    address: z.string().trim().max(200, 'That address is too long: keep it to one line.'),
    /** The map pin sent with a WhatsApp confirmation. Both, or neither. */
    latitude: z.number().min(-90).max(90).nullable(),
    longitude: z.number().min(-180).max(180).nullable(),
  })
  .refine((value) => (value.latitude === null) === (value.longitude === null), {
    message: 'Fill in both numbers of the map pin, or leave both empty.',
  });

/** Changes a branch's name, address and map pin. Its short name in addresses never changes. */
export async function saveBranch(
  db: Db,
  actor: Actor,
  input: z.input<typeof branchSchema>,
): Promise<{ name: string }> {
  assertActor(actor, 'settings.edit');
  const parsed = branchSchema.safeParse(input);
  if (!parsed.success) {
    throw firstProblem(parsed.error, 'Check the name, the address and the map pin.');
  }
  const ask = parsed.data;
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({ name: branch.name, address: branch.address })
      .from(branch)
      .where(eq(branch.id, ask.id))
      .limit(1)
      .for('update');
    if (!before) throw new UserError('That branch could not be found.');
    const [clash] = await tx
      .select({ id: branch.id })
      .from(branch)
      .where(sql`lower(${branch.name}) = ${ask.name.toLowerCase()}`)
      .limit(1);
    if (clash && clash.id !== ask.id) {
      throw new UserError('Another branch already has that name.');
    }
    await tx
      .update(branch)
      .set({
        name: ask.name,
        address: ask.address === '' ? null : ask.address,
        latitude: ask.latitude,
        longitude: ask.longitude,
      })
      .where(eq(branch.id, ask.id));
    await audit(tx, actor, 'branch.change', 'branch', ask.id, {
      from: before,
      to: { name: ask.name, address: ask.address === '' ? null : ask.address },
    });
    return { name: ask.name };
  });
}

/* ---- Services and prices ---- */

export const serviceSchema = z.object({
  id: z.uuid(),
  /** The list price of one, in whole paise. */
  pricePaise: z
    .number('Type the price in rupees, for example 1500.')
    .int()
    .min(0)
    .max(10_000_000, 'That price is too high: the most is ₹1,00,000.'),
  /** How long one session lasts. Left as it is for plans that are not booked with a person. */
  durationMin: z
    .number('Type the length in minutes, for example 60.')
    .int('The length must be whole minutes.')
    .min(5, 'A session must be at least 5 minutes.')
    .max(480, 'A session can be 8 hours (480 minutes) at most.')
    .refine((value) => value % 5 === 0, 'Give the length in steps of 5 minutes.'),
});

/**
 * Changes the list price of one service and how long a session lasts. Visits already booked keep
 * the price and the finish time they were booked with; packages have their own prices.
 */
export async function saveService(
  db: Db,
  actor: Actor,
  input: z.input<typeof serviceSchema>,
): Promise<{ name: string; pricePaise: number; durationMin: number; bookable: boolean }> {
  assertActor(actor, 'catalogue.edit');
  const parsed = serviceSchema.safeParse(input);
  if (!parsed.success) throw firstProblem(parsed.error, 'Check the price and the length.');
  const ask = parsed.data;
  return db.transaction(async (tx) => {
    const [before] = await tx
      .select({
        name: service.name,
        bookable: service.bookable,
        pricePaise: service.pricePaise,
        durationMin: service.durationMin,
      })
      .from(service)
      .where(eq(service.id, ask.id))
      .limit(1)
      .for('update');
    if (!before) throw new UserError('That service could not be found.');
    // A plan that runs by the calendar has no length to change.
    const durationMin = before.bookable ? ask.durationMin : before.durationMin;
    await tx
      .update(service)
      .set({ pricePaise: ask.pricePaise, durationMin })
      .where(eq(service.id, ask.id));
    await audit(tx, actor, 'service.change', 'service', ask.id, {
      from: { pricePaise: before.pricePaise, durationMin: before.durationMin },
      to: { pricePaise: ask.pricePaise, durationMin },
    });
    return {
      name: before.name,
      pricePaise: ask.pricePaise,
      durationMin,
      bookable: before.bookable,
    };
  });
}

/* ---- The team ---- */

const title = z
  .string()
  .trim()
  .min(2, 'Give them a title, for example Physiotherapist.')
  .max(60, 'That title is too long.');
const idList = z
  .array(z.uuid())
  .max(20)
  .transform((ids) => [...new Set(ids)]);

export const personChangeSchema = z.object({
  id: z.uuid(),
  title,
  branchIds: idList,
  serviceIds: idList,
  active: z.boolean(),
});

export const newPersonSchema = z.object({
  fullName: z.string().trim().min(2, 'Type their full name.').max(80, 'That name is too long.'),
  role: z.enum(ADDABLE_ROLES),
  title,
  branchIds: idList,
  serviceIds: idList,
});

/** Throws unless every branch and service named exists. */
async function assertKnown(tx: Tx, branchIds: string[], serviceIds: string[]): Promise<void> {
  if (branchIds.length > 0) {
    const found = await tx
      .select({ id: branch.id })
      .from(branch)
      .where(inArray(branch.id, branchIds));
    if (found.length !== branchIds.length) throw new UserError('One of those branches is gone.');
  }
  if (serviceIds.length > 0) {
    const found = await tx
      .select({ id: service.id })
      .from(service)
      .where(inArray(service.id, serviceIds));
    if (found.length !== serviceIds.length) throw new UserError('One of those services is gone.');
  }
}

/**
 * Adds a person to the team. They get no sign-in here and no weekly hours: they appear in the
 * calendar once hours are added.
 */
export async function addPerson(
  db: Db,
  actor: Actor,
  input: z.input<typeof newPersonSchema>,
): Promise<{ id: string; fullName: string }> {
  assertActor(actor, 'team.edit');
  const parsed = newPersonSchema.safeParse(input);
  if (!parsed.success) throw firstProblem(parsed.error, 'Check the name, the role and the title.');
  const ask = parsed.data;
  // Marketing is not tied to a branch and gives no sessions.
  const branchIds = ask.role === 'marketing' ? [] : ask.branchIds;
  const serviceIds = ask.role === 'marketing' ? [] : ask.serviceIds;
  if (ask.role !== 'marketing' && branchIds.length === 0) {
    throw new UserError('Choose at least one branch they work at.');
  }
  assertMayManage(actor, ask.role, branchIds);
  return db.transaction(async (tx) => {
    await assertKnown(tx, branchIds, serviceIds);
    const [same] = await tx
      .select({ id: staff.id })
      .from(staff)
      .where(sql`lower(${staff.fullName}) = ${ask.fullName.toLowerCase()}`)
      .limit(1);
    if (same) {
      throw new UserError(
        `Someone called ${ask.fullName} is already on the team. If they left and came back, switch them on again instead.`,
      );
    }
    const [made] = await tx
      .insert(staff)
      .values({ fullName: ask.fullName, role: ask.role, title: ask.title })
      .returning({ id: staff.id, fullName: staff.fullName });
    if (!made) throw new UserError('The person could not be saved.');
    if (branchIds.length > 0) {
      await tx
        .insert(staffBranch)
        .values(branchIds.map((branchId) => ({ staffId: made.id, branchId })));
    }
    if (serviceIds.length > 0) {
      await tx
        .insert(staffService)
        .values(serviceIds.map((serviceId) => ({ staffId: made.id, serviceId })));
    }
    await audit(tx, actor, 'staff.add', 'staff', made.id, {
      role: ask.role,
      title: ask.title,
      branchIds,
      serviceIds,
    });
    return made;
  });
}

/**
 * Changes a person's title, where they work, what they give and whether they are switched on.
 * Nobody is ever deleted: a person who leaves is switched off, and everything they did stays.
 */
export async function savePerson(
  db: Db,
  actor: Actor,
  input: z.input<typeof personChangeSchema>,
  now = new Date(),
): Promise<{ fullName: string; active: boolean }> {
  assertActor(actor, 'team.edit');
  const parsed = personChangeSchema.safeParse(input);
  if (!parsed.success) throw firstProblem(parsed.error, 'Check the title and try again.');
  const ask = parsed.data;
  return db.transaction(async (tx) => {
    await lockPerson(tx, ask.id);
    const [before] = await tx
      .select({
        fullName: staff.fullName,
        role: staff.role,
        title: staff.title,
        active: staff.active,
      })
      .from(staff)
      .where(eq(staff.id, ask.id))
      .limit(1)
      .for('update');
    if (!before) throw new UserError('That person could not be found.');
    const hadBranches = (
      await tx
        .select({ branchId: staffBranch.branchId })
        .from(staffBranch)
        .where(eq(staffBranch.staffId, ask.id))
    ).map((row) => row.branchId);
    const hadServices = (
      await tx
        .select({ serviceId: staffService.serviceId })
        .from(staffService)
        .where(eq(staffService.staffId, ask.id))
    ).map((row) => row.serviceId);
    // They must be allowed where the person works now, and where the person is being put.
    assertMayManage(actor, before.role, [...new Set([...hadBranches, ...ask.branchIds])]);
    await assertKnown(tx, ask.branchIds, ask.serviceIds);

    if (before.active && !ask.active && actor.kind === 'staff' && actor.user.actor.id === ask.id) {
      throw new UserError('You cannot switch yourself off: you would be signed out for good.');
    }
    const visits = await liveVisits(tx, ask.id, now);
    if (before.active && !ask.active) refuseIfInTheWay(visits);
    const droppedServices = hadServices.filter((id) => !ask.serviceIds.includes(id));
    refuseIfInTheWay(visits.filter((visit) => droppedServices.includes(visit.serviceId)));
    const droppedBranches = hadBranches.filter((id) => !ask.branchIds.includes(id));
    if (droppedBranches.length > 0) {
      const [working] = await tx
        .select({ name: branch.name })
        .from(roster)
        .innerJoin(branch, eq(branch.id, roster.branchId))
        .where(and(eq(roster.staffId, ask.id), inArray(roster.branchId, droppedBranches)))
        .limit(1);
      if (working) {
        throw new UserError(
          `${before.fullName} still has weekly hours at ${working.name}. Remove those hours under "Hours and leave" first.`,
        );
      }
    }

    await tx
      .update(staff)
      .set({ title: ask.title, active: ask.active })
      .where(eq(staff.id, ask.id));
    if (droppedBranches.length > 0) {
      await tx
        .delete(staffBranch)
        .where(
          and(eq(staffBranch.staffId, ask.id), inArray(staffBranch.branchId, droppedBranches)),
        );
    }
    const newBranches = ask.branchIds.filter((id) => !hadBranches.includes(id));
    if (newBranches.length > 0) {
      await tx
        .insert(staffBranch)
        .values(newBranches.map((branchId) => ({ staffId: ask.id, branchId })));
    }
    if (droppedServices.length > 0) {
      await tx
        .delete(staffService)
        .where(
          and(eq(staffService.staffId, ask.id), inArray(staffService.serviceId, droppedServices)),
        );
    }
    const newServices = ask.serviceIds.filter((id) => !hadServices.includes(id));
    if (newServices.length > 0) {
      await tx
        .insert(staffService)
        .values(newServices.map((serviceId) => ({ staffId: ask.id, serviceId })));
    }
    await audit(tx, actor, 'staff.change', 'staff', ask.id, {
      from: { title: before.title, active: before.active },
      to: { title: ask.title, active: ask.active },
      branchesAdded: newBranches,
      branchesRemoved: droppedBranches,
      servicesAdded: newServices,
      servicesRemoved: droppedServices,
    });
    return { fullName: before.fullName, active: ask.active };
  });
}

/* ---- Weekly hours ---- */

export const hoursSchema = z.object({
  staffId: z.uuid(),
  hours: z
    .array(
      z.object({
        branchId: z.uuid(),
        weekday: z.number().int().min(0).max(6),
        startMin: z.number().int().min(0).max(1440),
        endMin: z.number().int().min(0).max(1440),
      }),
    )
    .max(42),
});

/**
 * Replaces a person's weekly hours. The calendar and both booking forms read these hours, so the
 * free times they offer change at once. Refused when a booked visit that fits the old hours would
 * fall outside the new ones.
 */
export async function saveHours(
  db: Db,
  actor: Actor,
  input: z.input<typeof hoursSchema>,
  now = new Date(),
): Promise<{ fullName: string; stretches: number }> {
  assertActor(actor, 'team.edit');
  const parsed = hoursSchema.safeParse(input);
  if (!parsed.success) throw new UserError('Fill in both the start and the finish of every day.');
  const ask = parsed.data;
  const problem = hoursProblem(ask.hours);
  if (problem) throw new UserError(problem);
  try {
    return await db.transaction(async (tx) => {
      await lockPerson(tx, ask.staffId);
      const [person] = await tx
        .select({ fullName: staff.fullName, role: staff.role })
        .from(staff)
        .where(eq(staff.id, ask.staffId))
        .limit(1);
      if (!person) throw new UserError('That person could not be found.');
      const worksAt = (
        await tx
          .select({ branchId: staffBranch.branchId })
          .from(staffBranch)
          .where(eq(staffBranch.staffId, ask.staffId))
      ).map((row) => row.branchId);
      assertMayManage(actor, person.role, worksAt);
      if (ask.hours.some((stretch) => !worksAt.includes(stretch.branchId))) {
        throw new UserError(
          `${person.fullName} does not work at one of those branches. Add the branch to them under "Team" first.`,
        );
      }
      const before: Stretch[] = await tx
        .select({
          branchId: roster.branchId,
          weekday: roster.weekday,
          startMin: roster.startMin,
          endMin: roster.endMin,
        })
        .from(roster)
        .where(eq(roster.staffId, ask.staffId))
        .orderBy(asc(roster.weekday), asc(roster.startMin));
      refuseIfInTheWay(strandedVisits(before, ask.hours, await liveVisits(tx, ask.staffId, now)));
      await tx.delete(roster).where(eq(roster.staffId, ask.staffId));
      if (ask.hours.length > 0) {
        await tx
          .insert(roster)
          .values(ask.hours.map((stretch) => ({ ...stretch, staffId: ask.staffId })));
      }
      await audit(tx, actor, 'roster.change', 'staff', ask.staffId, {
        from: before,
        to: ask.hours,
      });
      return { fullName: person.fullName, stretches: ask.hours.length };
    });
  } catch (error) {
    // The database's own rule against overlapping hours is the last word.
    if (pgCode(error) === PG.overlap) {
      throw new UserError('Two stretches of work on the same day overlap.');
    }
    throw error;
  }
}

/* ---- Time off ---- */

const minute = z.number().int().min(0).max(1440);
export const leaveSchema = z
  .object({
    staffId: z.uuid(),
    firstDay: z.string().refine(isDay),
    lastDay: z.string().refine(isDay),
    /** Left out for whole days. */
    fromMin: minute.optional(),
    toMin: minute.optional(),
    reason: z.string().trim().max(120).optional(),
  })
  .refine((value) => (value.fromMin === undefined) === (value.toMin === undefined));

/** The longest single stretch of time off, in days. */
const LONGEST_LEAVE_DAYS = 366;

/**
 * Adds time off for one person. The calendar shows it and neither booking form offers those
 * times. Refused when a booked visit falls inside it.
 */
export async function addLeave(
  db: Db,
  actor: Actor,
  input: z.input<typeof leaveSchema>,
  now = new Date(),
): Promise<{ id: string; fullName: string; words: string }> {
  assertActor(actor, 'team.edit');
  const parsed = leaveSchema.safeParse(input);
  if (!parsed.success) throw new UserError('Choose the first and last day off.');
  const ask = parsed.data;
  const { startsAt, endsAt } = leaveSpan(ask);
  if (endsAt.getTime() <= startsAt.getTime()) {
    throw new UserError(
      ask.fromMin === undefined
        ? 'The last day off cannot be before the first.'
        : 'The time off must finish later than it starts.',
    );
  }
  if (endsAt.getTime() <= now.getTime()) {
    throw new UserError('Those days have already passed. Choose today or later.');
  }
  if (ask.lastDay > addDays(ask.firstDay, LONGEST_LEAVE_DAYS)) {
    throw new UserError(
      'That is more than a year. For someone who has left, switch them off under "Team".',
    );
  }
  if (ask.firstDay > addDays(istDay(now), 2 * LONGEST_LEAVE_DAYS)) {
    throw new UserError('That is more than two years away. Check the year.');
  }
  return db.transaction(async (tx) => {
    await lockPerson(tx, ask.staffId);
    const [person] = await tx
      .select({ fullName: staff.fullName, role: staff.role })
      .from(staff)
      .where(eq(staff.id, ask.staffId))
      .limit(1);
    if (!person) throw new UserError('That person could not be found.');
    const worksAt = (
      await tx
        .select({ branchId: staffBranch.branchId })
        .from(staffBranch)
        .where(eq(staffBranch.staffId, ask.staffId))
    ).map((row) => row.branchId);
    assertMayManage(actor, person.role, worksAt);
    const [already] = await tx
      .select({ startsAt: leave.startsAt, endsAt: leave.endsAt })
      .from(leave)
      .where(
        and(eq(leave.staffId, ask.staffId), lt(leave.startsAt, endsAt), gt(leave.endsAt, startsAt)),
      )
      .limit(1);
    if (already) {
      throw new UserError(
        `${person.fullName} already has time off then: ${leaveWords(already.startsAt, already.endsAt)}. Choose other days, or remove that one first.`,
      );
    }
    const visits = await liveVisits(tx, ask.staffId, now);
    refuseIfInTheWay(
      visits.filter(
        (visit) =>
          visit.startsAt.getTime() < endsAt.getTime() &&
          visit.endsAt.getTime() > startsAt.getTime(),
      ),
    );
    const [made] = await tx
      .insert(leave)
      .values({ staffId: ask.staffId, startsAt, endsAt, reason: ask.reason ? ask.reason : null })
      .returning({ id: leave.id });
    if (!made) throw new UserError('The time off could not be saved.');
    // The reason is the person's own business, so it is not copied into the record of changes.
    await audit(tx, actor, 'leave.add', 'staff', ask.staffId, {
      leaveId: made.id,
      startsAt: startsAt.toISOString(),
      endsAt: endsAt.toISOString(),
    });
    return { id: made.id, fullName: person.fullName, words: leaveWords(startsAt, endsAt) };
  });
}

/** Removes time off that has not begun. Time off that has started stays on record. */
export async function removeLeave(
  db: Db,
  actor: Actor,
  input: { leaveId: string },
  now = new Date(),
): Promise<{ fullName: string; words: string }> {
  assertActor(actor, 'team.edit');
  const leaveId = z.uuid().safeParse(input.leaveId);
  if (!leaveId.success) throw new UserError('That time off could not be found.');
  return db.transaction(async (tx) => {
    const [found] = await tx
      .select({
        staffId: leave.staffId,
        startsAt: leave.startsAt,
        endsAt: leave.endsAt,
        fullName: staff.fullName,
        role: staff.role,
      })
      .from(leave)
      .innerJoin(staff, eq(staff.id, leave.staffId))
      .where(eq(leave.id, leaveId.data))
      .limit(1);
    if (!found) throw new UserError('That time off could not be found. It may already be removed.');
    const worksAt = (
      await tx
        .select({ branchId: staffBranch.branchId })
        .from(staffBranch)
        .where(eq(staffBranch.staffId, found.staffId))
    ).map((row) => row.branchId);
    assertMayManage(actor, found.role, worksAt);
    if (found.startsAt.getTime() <= now.getTime()) {
      throw new UserError('That time off has already started, so it stays on record.');
    }
    await tx.delete(leave).where(eq(leave.id, leaveId.data));
    await audit(tx, actor, 'leave.remove', 'staff', found.staffId, {
      leaveId: leaveId.data,
      startsAt: found.startsAt.toISOString(),
      endsAt: found.endsAt.toISOString(),
    });
    return { fullName: found.fullName, words: leaveWords(found.startsAt, found.endsAt) };
  });
}
