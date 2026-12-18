import { and, eq, gt, lt, ne, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import {
  appointment,
  branch,
  client,
  clientPackage,
  creditEntry,
  fee,
  packageType,
  roster,
  service,
  staff,
} from '@/db/schema';
import { localTestDb, removeTestClients } from '@/db/testing';
import { addDays, atIst, istDay, weekdayOf } from '@/lib/ist';
import { SYSTEM, type Actor, type CurrentUser, type Role } from '@/modules/access';
import { creditsLeft, grantCredits } from '@/modules/packages';
import { BookingError, bookVisit, cancelVisit, keepSlot, moveVisit, stepVisit } from './booking';

/**
 * The booking rules against the real database on this PC, with two connections acting as two
 * people at the same moment. Skipped when no local database is configured.
 */
const one = localTestDb();
const two = localTestDb();

describe.skipIf(!one || !two)('booking, against the database', () => {
  const db = one?.db as Db;
  const other = two?.db as Db;
  const made: string[] = [];
  const now = new Date();
  let branchId = '';
  let staffId = '';
  let serviceId = '';
  let typeId = '';
  /** Free hours for that person, at least three days ahead, soonest first. */
  const free: Date[] = [];
  const nextFree = () => {
    const slot = free.shift();
    if (!slot) throw new Error('The test ran out of free times.');
    return slot;
  };

  async function newClient(sessions: number) {
    const [person] = await db
      .insert(client)
      .values({ fullName: `Zz Test ${String(made.length + 1)}`, homeBranchId: branchId })
      .returning({ id: client.id });
    if (!person) throw new Error('no client');
    made.push(person.id);
    let packageId: string | null = null;
    if (sessions > 0) {
      const today = istDay(now);
      const [bought] = await db
        .insert(clientPackage)
        .values({
          clientId: person.id,
          packageTypeId: typeId,
          branchId,
          name: 'Test pack',
          pricePaise: 100,
          startsOn: today,
          expiresOn: addDays(today, 60),
        })
        .returning({ id: clientPackage.id });
      if (!bought) throw new Error('no package');
      packageId = bought.id;
      await db.transaction((tx) =>
        grantCredits(tx, {
          clientPackageId: bought.id,
          lines: [{ serviceId, quantity: sessions }],
          actorStaffId: null,
        }),
      );
    }
    const left = async () =>
      packageId ? ((await creditsLeft(db, [packageId])).get(`${packageId} ${serviceId}`) ?? 0) : 0;
    return { id: person.id, packageId, left };
  }

  const ask = (clientId: string, startsAt: Date) => ({
    clientId,
    branchId,
    staffId,
    serviceId,
    startsAt,
    source: 'desk' as const,
  });

  function staffActor(role: Role, branchIds: string[], id = 'x'): Actor {
    const person = { id, fullName: role, role, title: role, branchIds };
    const user: CurrentUser = { actor: person, staff: person, role, viewingAs: false };
    return { kind: 'staff', user };
  }

  beforeAll(async () => {
    const [place] = await db.select().from(branch).where(eq(branch.slug, 'whitefield'));
    const [physio] = await db.select().from(service).where(eq(service.key, 'physio'));
    const [type] = await db.select().from(packageType).limit(1);
    if (!place || !physio || !type) throw new Error('Fill the database first: pnpm demo:reset');
    branchId = place.id;
    serviceId = physio.id;
    typeId = type.id;
    const [shift] = await db
      .select({ staffId: roster.staffId, startMin: roster.startMin, endMin: roster.endMin })
      .from(roster)
      .innerJoin(staff, eq(staff.id, roster.staffId))
      .where(and(eq(roster.branchId, branchId), eq(staff.senior, false)))
      .limit(1);
    if (!shift) throw new Error('no roster');
    staffId = shift.staffId;
    for (let ahead = 3; ahead <= 12 && free.length < 14; ahead += 1) {
      const day = addDays(istDay(now), ahead);
      if (weekdayOf(day) === 0) continue;
      for (let minute = shift.startMin; minute + 60 <= shift.endMin; minute += 60) {
        const startsAt = atIst(day, minute);
        const endsAt = atIst(day, minute + 60);
        const [busy] = await db
          .select({ id: appointment.id })
          .from(appointment)
          .where(
            and(
              eq(appointment.staffId, staffId),
              ne(appointment.status, 'cancelled'),
              lt(appointment.startsAt, endsAt),
              gt(appointment.endsAt, startsAt),
            ),
          )
          .limit(1);
        if (!busy) free.push(startsAt);
      }
    }
  });

  afterAll(async () => {
    await removeTestClients(db, made);
    await one?.close();
    await two?.close();
  });

  it('gives a time to exactly one of two people who ask at the same moment', async () => {
    const [a, b] = [await newClient(0), await newClient(0)];
    const slot = nextFree();
    const results = await Promise.allSettled([
      bookVisit(db, SYSTEM, ask(a.id, slot)),
      bookVisit(other, SYSTEM, ask(b.id, slot)),
    ]);
    const won = results.filter((result) => result.status === 'fulfilled');
    const lost = results.filter((result) => result.status === 'rejected');
    expect(won).toHaveLength(1);
    expect(lost).toHaveLength(1);
    expect((lost[0] as PromiseRejectedResult).reason).toBeInstanceOf(BookingError);
    expect(((lost[0] as PromiseRejectedResult).reason as BookingError).problem).toBe('taken');
  });

  it('never takes the last session twice', async () => {
    const person = await newClient(1);
    const results = await Promise.all([
      bookVisit(db, SYSTEM, ask(person.id, nextFree())),
      bookVisit(other, SYSTEM, ask(person.id, nextFree())),
    ]);
    expect(results.filter((result) => result.fromPackage)).toHaveLength(1);
    expect(await person.left()).toBe(0);
  });

  it('booked: holds one session. Cancelled in time: gives it back, no fee', async () => {
    const person = await newClient(2);
    const visit = await bookVisit(db, SYSTEM, ask(person.id, nextFree()));
    expect(visit.fromPackage).toBe(true);
    expect(visit.firstVisit).toBe(true);
    expect(await person.left()).toBe(1);
    const outcome = await cancelVisit(db, SYSTEM, { appointmentId: visit.id });
    expect(outcome).toEqual({ late: false, feePaise: 0, credit: 'release' });
    expect(await person.left()).toBe(2);
    expect(await db.select().from(fee).where(eq(fee.appointmentId, visit.id))).toHaveLength(0);
  });

  it('cancelled late: gives the session back and adds the ₹600 fee, once', async () => {
    const person = await newClient(2);
    const slot = nextFree();
    const visit = await bookVisit(db, SYSTEM, ask(person.id, slot));
    const twoHoursBefore = new Date(slot.getTime() - 2 * 3_600_000);
    const outcome = await cancelVisit(db, SYSTEM, { appointmentId: visit.id }, twoHoursBefore);
    expect(outcome).toEqual({ late: true, feePaise: 60_000, credit: 'release' });
    expect(await person.left()).toBe(2);
    const fees = await db.select().from(fee).where(eq(fee.appointmentId, visit.id));
    expect(fees).toHaveLength(1);
    expect(fees[0]).toMatchObject({ amountPaise: 60_000, status: 'due', kind: 'late_cancel' });
    await expect(cancelVisit(db, SYSTEM, { appointmentId: visit.id })).rejects.toThrow('moved on');
  });

  it('finished: the held session is spent, and cannot be spent again', async () => {
    const person = await newClient(2);
    const slot = nextFree();
    const visit = await bookVisit(db, SYSTEM, ask(person.id, slot));
    const during = new Date(slot.getTime() + 5 * 60_000);
    await stepVisit(db, SYSTEM, { appointmentId: visit.id, step: 'arrive' }, during);
    await stepVisit(db, SYSTEM, { appointmentId: visit.id, step: 'start' }, during);
    await stepVisit(db, SYSTEM, { appointmentId: visit.id, step: 'finish' }, during);
    expect(await person.left()).toBe(1);
    await expect(
      stepVisit(db, SYSTEM, { appointmentId: visit.id, step: 'finish' }, during),
    ).rejects.toThrow('moved on');
    const lines = await db
      .select({ kind: creditEntry.kind })
      .from(creditEntry)
      .where(eq(creditEntry.appointmentId, visit.id));
    expect(lines.map((line) => line.kind).sort()).toEqual(['hold', 'use']);
  });

  it('no-show: the session is spent, and only after the visit has begun', async () => {
    const person = await newClient(2);
    const slot = nextFree();
    const visit = await bookVisit(db, SYSTEM, ask(person.id, slot));
    await expect(
      stepVisit(db, SYSTEM, { appointmentId: visit.id, step: 'no_show' }),
    ).rejects.toThrow('not started');
    const after = new Date(slot.getTime() + 20 * 60_000);
    await stepVisit(db, SYSTEM, { appointmentId: visit.id, step: 'no_show' }, after);
    expect(await person.left()).toBe(1);
  });

  it('moved: keeps its session, and cannot land on a time that is taken', async () => {
    const [person, someone] = [await newClient(2), await newClient(0)];
    const visit = await bookVisit(db, SYSTEM, ask(person.id, nextFree()));
    const taken = nextFree();
    await bookVisit(db, SYSTEM, ask(someone.id, taken));
    await expect(
      moveVisit(db, SYSTEM, { appointmentId: visit.id, staffId, startsAt: taken }),
    ).rejects.toThrow('just been taken');
    const to = nextFree();
    const moved = await moveVisit(db, SYSTEM, { appointmentId: visit.id, staffId, startsAt: to });
    expect(moved.late).toBe(false);
    expect(await person.left()).toBe(1);
    const [row] = await db.select().from(appointment).where(eq(appointment.id, visit.id));
    expect(row?.startsAt.getTime()).toBe(to.getTime());
  });

  it('a time kept on WhatsApp blocks everyone but the person who kept it', async () => {
    const [person, someone] = [await newClient(0), await newClient(0)];
    const slot = nextFree();
    await keepSlot(db, { staffId, branchId, serviceId, startsAt: slot, holder: 'form-1' });
    await expect(bookVisit(other, SYSTEM, ask(someone.id, slot))).rejects.toThrow(
      'just been taken',
    );
    const visit = await bookVisit(db, SYSTEM, { ...ask(person.id, slot), holder: 'form-1' });
    expect(visit.id).toBeTruthy();
  });

  it('refuses times outside working hours, off the grid, or in the past', async () => {
    const person = await newClient(0);
    const day = istDay(nextFree());
    await expect(bookVisit(db, SYSTEM, ask(person.id, atIst(day, 3 * 60)))).rejects.toThrow(
      'working hours',
    );
    await expect(bookVisit(db, SYSTEM, ask(person.id, atIst(day, 10 * 60 + 7)))).rejects.toThrow(
      'that minute',
    );
    await expect(
      bookVisit(db, SYSTEM, ask(person.id, atIst(addDays(istDay(now), -1), 10 * 60))),
    ).rejects.toThrow('already passed');
  });

  it('refuses people who may not book here', async () => {
    const person = await newClient(0);
    const slot = nextFree();
    await expect(
      bookVisit(db, staffActor('front_desk', ['another-branch']), ask(person.id, slot)),
    ).rejects.toThrow('Not allowed');
    await expect(bookVisit(db, staffActor('marketing', []), ask(person.id, slot))).rejects.toThrow(
      'Not allowed',
    );
    await expect(
      bookVisit(db, { kind: 'client', clientId: 'someone-else' }, ask(person.id, slot)),
    ).rejects.toThrow('Not allowed');
  });

  it('lets a physio step only their own visits', async () => {
    const person = await newClient(0);
    const slot = nextFree();
    const visit = await bookVisit(db, SYSTEM, ask(person.id, slot));
    const during = new Date(slot.getTime() + 60_000);
    await expect(
      stepVisit(
        db,
        staffActor('physio', [branchId], '00000000-0000-4000-8000-000000000999'),
        { appointmentId: visit.id, step: 'arrive' },
        during,
      ),
    ).rejects.toThrow('someone else');
  });

  it('keeps credit lines and visits from being changed or deleted', async () => {
    const person = await newClient(1);
    const visit = await bookVisit(db, SYSTEM, ask(person.id, nextFree()));
    await expect(
      db.update(creditEntry).set({ delta: 5 }).where(eq(creditEntry.appointmentId, visit.id)),
    ).rejects.toThrow();
    await expect(
      db.delete(creditEntry).where(eq(creditEntry.appointmentId, visit.id)),
    ).rejects.toThrow();
    await expect(db.delete(appointment).where(eq(appointment.id, visit.id))).rejects.toThrow();
    await expect(
      db.execute(
        sql`insert into appointment (branch_id, staff_id, client_id, service_id, starts_at, ends_at, price_paise)
            select branch_id, staff_id, client_id, service_id, starts_at, ends_at, price_paise
            from appointment where id = ${visit.id}`,
      ),
    ).rejects.toThrow();
  });
});
