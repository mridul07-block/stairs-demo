import { and, eq, gt, sql } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import { auditEvent, branch, client, leave, roster, service, staff } from '@/db/schema';
import {
  lastAuditId,
  localTestDb,
  removeTestAudit,
  removeTestClients,
  removeTestStaff,
} from '@/db/testing';
import { addDays, atIst, istDay, weekdayOf } from '@/lib/ist';
import { UserError } from '@/lib/result';
import { AccessDeniedError } from '@/modules/access';
import { testActor, testUser } from '@/modules/access/testing';
import { freeTimes } from '@/modules/scheduling';
import { loadSettings } from '@/modules/settings';
import { branchDetails, hoursBoard, serviceDetails, teamPeople } from './queries';
import {
  addLeave,
  addPerson,
  removeLeave,
  saveBranch,
  saveHours,
  savePerson,
  saveService,
} from './service';

/**
 * The Settings screens' writes against the database on this PC, and the proof that a change of
 * hours or time off changes the free times the calendar and both booking forms offer.
 *
 * The test works on a person it adds itself, so nobody's real hours are touched. The one branch
 * and the one service it changes are put back as they were, and everything it adds is removed.
 */
const local = localTestDb();

describe.skipIf(!local)(
  'branches, services, team, hours and time off, against the database',
  () => {
    const db = local?.db as Db;
    const now = new Date();
    const today = istDay(now);
    /** A day far enough ahead that nothing about "now" matters. */
    const day = addDays(today, 6);
    const weekday = weekdayOf(day);
    const madeStaff: string[] = [];
    const madeClients: string[] = [];
    let auditFloor = 0;
    let ownerId = '';
    let managerId = '';
    let hereId = '';
    let thereId = '';
    let physioId = '';
    let massageId = '';
    let minutes = 60;
    let grid = 30;
    let personId = '';
    let placeBefore: typeof branch.$inferSelect | undefined;
    let serviceBefore: typeof service.$inferSelect | undefined;

    const owner = () => testActor('owner', [], ownerId);
    const week = (startMin: number, endMin: number, branchId = hereId) => [
      { branchId, weekday, startMin, endMin },
    ];
    /** The start times offered for the test person on the test day, as the booking forms get them. */
    const offered = async (): Promise<number[] | null> => {
      const free = await freeTimes(
        db,
        { branchId: hereId, serviceId: physioId, day, staffId: personId },
        now,
      );
      return free.find((item) => item.staffId === personId)?.starts ?? null;
    };
    const hoursOf = () =>
      db
        .select({ startMin: roster.startMin, endMin: roster.endMin })
        .from(roster)
        .where(eq(roster.staffId, personId));
    const lineAbout = async (entity: string, entityId: string, action: string) => {
      const [line] = await db
        .select({ by: auditEvent.actorStaffId, detail: auditEvent.detail })
        .from(auditEvent)
        .where(
          and(
            gt(auditEvent.id, auditFloor),
            eq(auditEvent.entity, entity),
            eq(auditEvent.entityId, entityId),
            eq(auditEvent.action, action),
          ),
        )
        .limit(1);
      return line;
    };
    /** A booked visit with the test person, made directly so the test does not depend on booking. */
    async function bookedVisit(startMin: number): Promise<string> {
      const [person] = await db
        .insert(client)
        .values({ fullName: `Zz Settings ${String(madeClients.length + 1)}`, homeBranchId: hereId })
        .returning({ id: client.id });
      if (!person) throw new Error('no client');
      madeClients.push(person.id);
      const [visit] = await db.execute<{ id: string }>(sql`
      insert into appointment (branch_id, staff_id, client_id, service_id, starts_at, ends_at,
                               status, price_paise, source)
      values (${hereId}, ${personId}, ${person.id}, ${physioId},
              ${atIst(day, startMin).toISOString()}::timestamptz,
              ${atIst(day, startMin + minutes).toISOString()}::timestamptz, 'booked', 0, 'desk')
      returning id`);
      if (!visit) throw new Error('no visit');
      return visit.id;
    }

    beforeAll(async () => {
      const places = await db.select().from(branch);
      const here = places.find((place) => place.slug === 'whitefield');
      const there = places.find((place) => place.slug === 'ulsoor');
      const services = await db.select().from(service);
      const physio = services.find((item) => item.key === 'physio');
      const massage = services.find((item) => item.key === 'massage');
      const people = await db.select({ id: staff.id, role: staff.role }).from(staff);
      const boss = people.find((person) => person.role === 'owner');
      const manager = people.find((person) => person.role === 'branch_manager');
      if (!here || !there || !physio || !massage || !boss || !manager) {
        throw new Error('Fill the database first: pnpm demo:reset');
      }
      hereId = here.id;
      thereId = there.id;
      physioId = physio.id;
      massageId = massage.id;
      minutes = physio.durationMin;
      ownerId = boss.id;
      managerId = manager.id;
      grid = (await loadSettings(db))['booking.grid_minutes'];
      auditFloor = await lastAuditId(db);
    });

    afterAll(async () => {
      if (placeBefore) {
        const { id, name, address, latitude, longitude } = placeBefore;
        await db
          .update(branch)
          .set({ name, address, latitude, longitude })
          .where(eq(branch.id, id));
        await removeTestAudit(db, auditFloor, 'branch', [id]);
      }
      if (serviceBefore) {
        const { id, pricePaise, durationMin } = serviceBefore;
        await db.update(service).set({ pricePaise, durationMin }).where(eq(service.id, id));
        await removeTestAudit(db, auditFloor, 'service', [id]);
      }
      await removeTestClients(db, madeClients);
      await removeTestStaff(db, madeStaff);
      await local?.close();
    });

    it('adds a person without a sign-in, on record, and refuses the same name twice', async () => {
      const fullName = `Zz Settings Test ${String(Date.now())}`;
      const made = await addPerson(db, owner(), {
        fullName,
        role: 'physio',
        title: 'Physiotherapist',
        branchIds: [hereId],
        serviceIds: [physioId, massageId],
      });
      madeStaff.push(made.id);
      personId = made.id;
      const [row] = await db.select().from(staff).where(eq(staff.id, personId));
      expect(row).toMatchObject({ fullName, role: 'physio', active: true, authUserId: null });
      const listed = (await teamPeople(db, testUser('owner'))).find((item) => item.id === personId);
      expect(listed).toMatchObject({ hasLogin: false, branchIds: [hereId] });
      expect(listed?.serviceIds.sort()).toEqual([physioId, massageId].sort());
      expect((await lineAbout('staff', personId, 'staff.add'))?.by).toBe(ownerId);
      await expect(
        addPerson(db, owner(), {
          fullName: fullName.toUpperCase(),
          role: 'physio',
          title: 'Physiotherapist',
          branchIds: [hereId],
          serviceIds: [],
        }),
      ).rejects.toThrow(/already on the team/);
      await expect(
        addPerson(db, owner(), {
          fullName: 'Zz Nowhere',
          role: 'coach',
          title: 'Strength coach',
          branchIds: [],
          serviceIds: [],
        }),
      ).rejects.toThrow('Choose at least one branch they work at.');
      // With no weekly hours yet, no time is offered with them.
      expect(await offered()).toBeNull();
    });

    it('weekly hours decide which times are offered, and a change shows at once', async () => {
      await saveHours(db, owner(), { staffId: personId, hours: week(600, 780) });
      const morning = await offered();
      expect(morning?.[0]).toBe(600);
      expect(morning?.at(-1)).toBe(780 - minutes);
      expect(morning).toHaveLength((180 - minutes) / grid + 1);

      await saveHours(db, owner(), { staffId: personId, hours: week(840, 1020) });
      const afternoon = await offered();
      expect(afternoon?.[0]).toBe(840);
      expect(afternoon?.at(-1)).toBe(1020 - minutes);
      expect(afternoon?.some((start) => start < 840)).toBe(false);
      expect(await hoursOf()).toEqual([{ startMin: 840, endMin: 1020 }]);
      expect((await hoursBoard(db, testUser('owner'), now)).hours.get(personId)).toEqual([
        { branchId: hereId, weekday, startMin: 840, endMin: 1020 },
      ]);
      const line = await lineAbout('staff', personId, 'roster.change');
      expect(line?.by).toBe(ownerId);
    });

    it('refuses hours that overlap, run backwards, or are at a branch the person is not in', async () => {
      const ask = (hours: ReturnType<typeof week>) =>
        saveHours(db, owner(), { staffId: personId, hours });
      await expect(ask([...week(600, 780), ...week(720, 900)])).rejects.toThrow(/overlap/);
      await expect(ask(week(900, 600))).rejects.toThrow(/finish must be later/);
      await expect(ask(week(840, 1020, thereId))).rejects.toThrow(/does not work at one of those/);
      expect(await hoursOf()).toEqual([{ startMin: 840, endMin: 1020 }]);
    });

    it('time off takes those times away, and removing it gives them back', async () => {
      const full = await offered();
      const part = await addLeave(
        db,
        owner(),
        {
          staffId: personId,
          firstDay: day,
          lastDay: day,
          fromMin: 840,
          toMin: 900,
          reason: 'Course',
        },
        now,
      );
      const around = await offered();
      expect(around?.some((start) => start < 900)).toBe(false);
      expect(around?.[0]).toBe(900);
      const board = await hoursBoard(db, testUser('owner'), now);
      expect(board.timeOff.get(personId)).toMatchObject([
        { id: part.id, reason: 'Course', canRemove: true },
      ]);

      // A second stretch may not overlap the first.
      await expect(
        addLeave(db, owner(), { staffId: personId, firstDay: day, lastDay: day }, now),
      ).rejects.toThrow(/already has time off then/);
      await removeLeave(db, owner(), { leaveId: part.id }, now);
      expect(await offered()).toEqual(full);

      const whole = await addLeave(
        db,
        owner(),
        { staffId: personId, firstDay: addDays(day, -1), lastDay: addDays(day, 1) },
        now,
      );
      expect(await offered()).toEqual([]);
      expect((await lineAbout('staff', personId, 'leave.add'))?.by).toBe(ownerId);
      await removeLeave(db, owner(), { leaveId: whole.id }, now);
      expect(await offered()).toEqual(full);
      expect(await lineAbout('staff', personId, 'leave.remove')).toBeDefined();
      expect(await db.select().from(leave).where(eq(leave.staffId, personId))).toEqual([]);
    });

    it('refuses time off that has passed, runs backwards, or has already begun when removing', async () => {
      const ask = (firstDay: string, lastDay: string) =>
        addLeave(db, owner(), { staffId: personId, firstDay, lastDay }, now);
      await expect(ask(addDays(today, -3), addDays(today, -2))).rejects.toThrow(/already passed/);
      await expect(ask(addDays(day, 2), day)).rejects.toThrow(/cannot be before the first/);
      const started = await ask(today, today);
      await expect(removeLeave(db, owner(), { leaveId: started.id }, now)).rejects.toThrow(
        /already started/,
      );
      const later = (await hoursBoard(db, testUser('owner'), now)).timeOff.get(personId);
      expect(later).toMatchObject([{ id: started.id, canRemove: false }]);
    });

    it('a booked visit in the way stops the change, and nothing is cancelled', async () => {
      const visitId = await bookedVisit(840);
      const stillBooked = async () => {
        const [row] = await db.execute<{ status: string }>(
          sql`select status from appointment where id = ${visitId}`,
        );
        return row?.status;
      };
      const inTheWay = /^1 booked visit is in the way: .* at 2:00 pm\. Move or cancel it/;

      // Shorter hours that would leave the visit outside them.
      await expect(
        saveHours(db, owner(), { staffId: personId, hours: week(900, 1020) }, now),
      ).rejects.toThrow(inTheWay);
      // No hours at all.
      await expect(saveHours(db, owner(), { staffId: personId, hours: [] }, now)).rejects.toThrow(
        inTheWay,
      );
      expect(await hoursOf()).toEqual([{ startMin: 840, endMin: 1020 }]);
      // Time off over the visit.
      await expect(
        addLeave(db, owner(), { staffId: personId, firstDay: day, lastDay: day }, now),
      ).rejects.toThrow(inTheWay);
      // Switching the person off, or taking the service away from them.
      const person = { id: personId, title: 'Physiotherapist', branchIds: [hereId] };
      await expect(
        savePerson(
          db,
          owner(),
          { ...person, serviceIds: [physioId, massageId], active: false },
          now,
        ),
      ).rejects.toThrow(inTheWay);
      await expect(
        savePerson(db, owner(), { ...person, serviceIds: [massageId], active: true }, now),
      ).rejects.toThrow(inTheWay);
      await expect(
        savePerson(
          db,
          owner(),
          { ...person, branchIds: [], serviceIds: [physioId], active: true },
          now,
        ),
      ).rejects.toThrow(/still has weekly hours at Whitefield/);
      expect(await stillBooked()).toBe('booked');
      const [same] = await db.select().from(staff).where(eq(staff.id, personId));
      expect(same?.active).toBe(true);

      // Hours that still hold the visit are fine, and so is everything once it is cancelled.
      await saveHours(db, owner(), { staffId: personId, hours: week(780, 960) }, now);
      await db.execute(
        sql`update appointment set status = 'cancelled', cancelled_at = now() where id = ${visitId}`,
      );
      await saveHours(db, owner(), { staffId: personId, hours: week(900, 1020) }, now);
      expect(await hoursOf()).toEqual([{ startMin: 900, endMin: 1020 }]);
    });

    it('changes a title and services, and switches a person off without deleting them', async () => {
      await savePerson(
        db,
        owner(),
        {
          id: personId,
          title: 'Senior physiotherapist',
          branchIds: [hereId, thereId],
          serviceIds: [physioId],
          active: true,
        },
        now,
      );
      const listed = (await teamPeople(db, testUser('owner'))).find((item) => item.id === personId);
      expect(listed).toMatchObject({ title: 'Senior physiotherapist', serviceIds: [physioId] });
      expect(listed?.branchIds.sort()).toEqual([hereId, thereId].sort());
      expect(await offered()).not.toBeNull();

      await savePerson(
        db,
        owner(),
        {
          id: personId,
          title: 'Senior physiotherapist',
          branchIds: [hereId, thereId],
          serviceIds: [physioId],
          active: false,
        },
        now,
      );
      // Nothing is offered with someone who is switched off, and they are still on the team list.
      expect(await offered()).toBeNull();
      const off = (await teamPeople(db, testUser('owner'))).find((item) => item.id === personId);
      expect(off?.active).toBe(false);
      expect((await lineAbout('staff', personId, 'staff.change'))?.by).toBe(ownerId);
      // Switched on again, they are offered again. Nobody may switch themself off.
      const same = {
        id: personId,
        title: 'Senior physiotherapist',
        branchIds: [hereId, thereId],
        serviceIds: [physioId],
      };
      const self = testActor('owner', [], personId);
      await expect(savePerson(db, self, { ...same, active: true }, now)).resolves.toMatchObject({
        active: true,
      });
      expect(await offered()).not.toBeNull();
      await expect(savePerson(db, self, { ...same, active: false }, now)).rejects.toThrow(
        /cannot switch yourself off/,
      );
    });

    it('changes a price and a length, and puts the service back', async () => {
      const [before] = await db.select().from(service).where(eq(service.key, 'strength-semi'));
      if (!before) throw new Error('no service');
      serviceBefore = before;
      const saved = await saveService(db, owner(), {
        id: before.id,
        pricePaise: 175_050,
        durationMin: 45,
      });
      expect(saved).toMatchObject({ pricePaise: 175_050, durationMin: 45 });
      const listed = (await serviceDetails(db, testUser('owner'))).find(
        (item) => item.id === before.id,
      );
      expect(listed).toMatchObject({ pricePaise: 175_050, durationMin: 45 });
      expect((await lineAbout('service', before.id, 'service.change'))?.detail).toEqual({
        from: { pricePaise: before.pricePaise, durationMin: before.durationMin },
        to: { pricePaise: 175_050, durationMin: 45 },
      });
      const ask = (pricePaise: number, durationMin: number) =>
        saveService(db, owner(), { id: before.id, pricePaise, durationMin });
      await expect(ask(-100, 45)).rejects.toBeInstanceOf(UserError);
      await expect(ask(Number.NaN, 45)).rejects.toThrow(/Type the price in rupees/);
      await expect(ask(100_000, 47)).rejects.toThrow(/steps of 5 minutes/);
      await expect(ask(100_000, 600)).rejects.toThrow(/8 hours/);
    });

    it('changes a branch address and map pin, and puts the branch back', async () => {
      const [before] = await db.select().from(branch).where(eq(branch.slug, 'new-bel-road'));
      if (!before) throw new Error('no branch');
      placeBefore = before;
      const ask = (changes: Partial<Parameters<typeof saveBranch>[2]>) =>
        saveBranch(db, owner(), {
          id: before.id,
          name: before.name,
          address: '12 Test Lane, New BEL Road',
          latitude: 13.03,
          longitude: 77.57,
          ...changes,
        });
      await ask({});
      const listed = (await branchDetails(db, testUser('owner'))).find(
        (item) => item.id === before.id,
      );
      expect(listed).toMatchObject({
        slug: 'new-bel-road',
        address: '12 Test Lane, New BEL Road',
        latitude: 13.03,
        active: true,
      });
      expect((await lineAbout('branch', before.id, 'branch.change'))?.by).toBe(ownerId);
      await expect(ask({ longitude: null })).rejects.toThrow(/both numbers of the map pin/);
      await expect(ask({ name: ' ' })).rejects.toThrow('Give the branch a name.');
      await expect(ask({ name: 'whitefield' })).rejects.toThrow(/already has that name/);
      await ask({ address: '', latitude: null, longitude: null });
      const [cleared] = await db.select().from(branch).where(eq(branch.id, before.id));
      expect(cleared).toMatchObject({ address: null, latitude: null, longitude: null });
    });

    it('a role without the permission is refused, and so is a manager outside their branch', async () => {
      const hours = { staffId: personId, hours: week(600, 780) };
      const time = { staffId: personId, firstDay: addDays(day, 20), lastDay: addDays(day, 20) };
      const person = {
        id: personId,
        title: 'Physiotherapist',
        branchIds: [hereId, thereId],
        serviceIds: [physioId],
        active: true,
      };
      const fresh = {
        fullName: 'Zz Not Allowed',
        role: 'physio' as const,
        title: 'Physiotherapist',
        branchIds: [hereId],
        serviceIds: [],
      };
      const refused = (work: Promise<unknown>) =>
        expect(work).rejects.toBeInstanceOf(AccessDeniedError);
      for (const role of ['front_desk', 'physio', 'coach', 'marketing'] as const) {
        const actor = testActor(role, [hereId, thereId], managerId);
        await refused(saveHours(db, actor, hours, now));
        await refused(addLeave(db, actor, time, now));
        await refused(savePerson(db, actor, person, now));
        await refused(addPerson(db, actor, fresh));
        await refused(removeLeave(db, actor, { leaveId: personId }, now));
        await refused(saveService(db, actor, { id: physioId, pricePaise: 1, durationMin: 60 }));
        await refused(
          saveBranch(db, actor, {
            id: hereId,
            name: 'X',
            address: '',
            latitude: null,
            longitude: null,
          }),
        );
        const user = testUser(role, [hereId]);
        await refused(teamPeople(db, user));
        await refused(hoursBoard(db, user, now));
        await refused(branchDetails(db, user));
        await refused(serviceDetails(db, user));
      }
      // A branch manager may change their own team, but not prices, branches or another branch.
      const elsewhere = testActor('branch_manager', [thereId], managerId);
      await refused(saveHours(db, elsewhere, hours, now));
      await refused(addLeave(db, elsewhere, time, now));
      await refused(savePerson(db, elsewhere, person, now));
      await refused(addPerson(db, elsewhere, fresh));
      await refused(
        addPerson(db, testActor('branch_manager', [hereId], managerId), {
          ...fresh,
          role: 'branch_manager',
        }),
      );
      const manager = testActor('branch_manager', [hereId, thereId], managerId);
      await refused(saveService(db, manager, { id: physioId, pricePaise: 1, durationMin: 60 }));
      await refused(
        saveBranch(db, manager, {
          id: hereId,
          name: 'X',
          address: '',
          latitude: null,
          longitude: null,
        }),
      );
      await refused(
        savePerson(db, manager, { ...person, id: ownerId, branchIds: [], serviceIds: [] }, now),
      );
      // A client or nobody at all gets nowhere either.
      await refused(saveHours(db, { kind: 'client', clientId: personId }, hours, now));
      const [unchanged] = await db.select().from(service).where(eq(service.id, physioId));
      expect(unchanged?.pricePaise).not.toBe(1);
      expect(await db.select().from(staff).where(eq(staff.fullName, 'Zz Not Allowed'))).toEqual([]);

      // The manager of both branches may set this person's hours.
      await expect(saveHours(db, manager, hours, now)).resolves.toMatchObject({ stretches: 1 });
    });
  },
);
