import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import { localTestDb } from '@/db/testing';
import { addDays, atIst, istDay, mondayOf, weekdayOf } from '@/lib/ist';
import { AccessDeniedError } from '@/modules/access';
import { testUser } from '@/modules/access/testing';
import {
  branchAverage,
  branchFullness,
  forecastInputs,
  nextFreeTimes,
  personFigures,
  teamFigures,
} from './queries';
import { averageFigures, fullPct } from './rules';

/**
 * The Team figures against sums written a second, simpler way. Reads only: nothing is added,
 * changed or removed. (The leave table is empty in the sample data, so taking leave off the
 * rostered hours is not exercised here.)
 */
const local = localTestDb();

describe.skipIf(!local)('team figures, against the database', () => {
  const db = local?.db as Db;
  const now = new Date();
  const today = istDay(now);
  const monday = mondayOf(today);
  const owner = testUser('owner');

  const branchOf = async (slug: string) => {
    const [row] = await db.execute<{ id: string }>(sql`select id from branch where slug = ${slug}`);
    if (!row) throw new Error('Fill the database first: pnpm demo:reset');
    return row.id;
  };

  it('how full each branch is this week matches a plain count of roster and visits', async () => {
    const found = await branchFullness(db, owner, monday);
    const from = atIst(monday).toISOString();
    const to = atIst(addDays(monday, 6)).toISOString();
    const plain = await db.execute<{ id: string; name: string; have: number; used: number }>(sql`
      select b.id, b.name,
             (select coalesce(sum(r.end_min - r.start_min), 0)
                from roster r
               where r.branch_id = b.id and r.weekday between 1 and 6
                 and r.staff_id in (select ss.staff_id from staff_service ss
                                      join service s on s.id = ss.service_id
                                      join staff p on p.id = ss.staff_id
                                     where s.kind = 'physio' and p.active))::int as have,
             (select coalesce(sum(extract(epoch from a.ends_at - a.starts_at)) / 60, 0)
                from appointment a
               where a.branch_id = b.id and a.status <> 'cancelled'
                 and a.service_id in (select id from service where kind = 'physio')
                 and a.starts_at >= ${from}::timestamptz
                 and a.starts_at < ${to}::timestamptz)::int as used
        from branch b
       where b.active
       order by b.sort_order, b.name`);
    const expected = plain
      .filter((row) => row.have > 0)
      .map((row) => ({
        branchId: row.id,
        name: row.name,
        availableMin: row.have,
        bookedMin: row.used,
      }));
    expect(found).toEqual(expected);
    expect(found.length).toBeGreaterThan(0);
    for (const row of found) {
      expect(row.bookedMin).toBeGreaterThan(0);
      expect(row.bookedMin).toBeLessThanOrEqual(row.availableMin);
    }
    console.info(
      `Physiotherapy, week of ${monday}: ` +
        found
          .map(
            (row) =>
              `${row.name} ${fullPct(row.bookedMin, row.availableMin)}% (${row.bookedMin / 60} of ${row.availableMin / 60} hours)`,
          )
          .join(', '),
    );
  });

  it('takes any day of the week for the week, and other kinds of service', async () => {
    const midweek = await branchFullness(db, owner, addDays(monday, 3));
    expect(midweek).toEqual(await branchFullness(db, owner, monday));
    const strength = await branchFullness(db, owner, monday, 'strength');
    const [plain] = await db.execute<{ branches: number }>(sql`
      select count(distinct r.branch_id)::int as branches
        from roster r
        join staff_service ss on ss.staff_id = r.staff_id
        join service s on s.id = ss.service_id
       where s.kind = 'strength'`);
    expect(strength).toHaveLength(plain?.branches ?? -1);
  });

  it('a branch manager is given only their own branch', async () => {
    const koramangala = await branchOf('koramangala');
    const manager = testUser('branch_manager', [koramangala]);
    const all = await branchFullness(db, owner, monday);
    const mine = await branchFullness(db, manager, monday);
    expect(mine).toEqual(all.filter((row) => row.branchId === koramangala));
    expect(mine).toHaveLength(1);
    const forecast = await forecastInputs(db, manager, now);
    expect(forecast.map((row) => row.branchId)).toEqual([koramangala]);
    const free = await nextFreeTimes(db, manager, now);
    expect([...free.keys()]).toEqual([koramangala]);
  });

  it('nobody else is given anything', async () => {
    const koramangala = await branchOf('koramangala');
    const whitefield = await branchOf('whitefield');
    for (const role of ['front_desk', 'physio', 'coach', 'marketing'] as const) {
      const user = testUser(role, [koramangala]);
      await expect(branchFullness(db, user, monday)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(forecastInputs(db, user, now)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(nextFreeTimes(db, user, now)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(teamFigures(db, user, koramangala, 30, now)).rejects.toBeInstanceOf(
        AccessDeniedError,
      );
    }
    const manager = testUser('branch_manager', [koramangala]);
    await expect(teamFigures(db, manager, whitefield, 30, now)).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
  });

  it("three people's figures match sums written one figure at a time", async () => {
    const koramangala = await branchOf('koramangala');
    const days = 30;
    const since = atIst(addDays(today, -days)).toISOString();
    const until = now.toISOString();
    const team = await teamFigures(db, owner, koramangala, days, now);
    expect(team.length).toBeGreaterThan(3);
    expect(team.map((person) => person.name)).toEqual(
      [...team.map((person) => person.name)].sort((a, b) => a.localeCompare(b)),
    );

    // One physio, one coach and one massage therapist, so every path is walked.
    const picked = ['Physiotherapist', 'Strength coach', 'Massage therapist'].map((title) => {
      const person = team.find((item) => item.title === title);
      if (!person) throw new Error(`No ${title} at Koramangala: pnpm demo:reset`);
      return person;
    });

    for (const person of picked) {
      const mine = sql`a.staff_id = ${person.id} and a.branch_id = ${koramangala}
        and a.starts_at >= ${since}::timestamptz and a.starts_at < ${until}::timestamptz`;
      const [visits] = await db.execute<{
        worked: number;
        clients: number;
        came: number;
        missed: number;
      }>(sql`
        select coalesce(sum(extract(epoch from a.ends_at - a.starts_at))
                          filter (where a.status = 'done') / 60, 0)::int as worked,
               count(distinct a.client_id) filter (where a.status = 'done')::int as clients,
               count(*) filter (where a.status in ('done', 'in_session', 'arrived'))::int as came,
               count(*) filter (where a.status = 'no_show')::int as missed
          from appointment a
         where ${mine}`);
      const [again] = await db.execute<{ seen: number; back: number }>(sql`
        with last as (
          select a.client_id, max(a.starts_at) as at
            from appointment a
           where ${mine} and a.status = 'done'
           group by a.client_id
        )
        select (select count(*) from last)::int as seen,
               (select count(distinct l.client_id)
                  from last l
                  join appointment a on a.staff_id = ${person.id}
                                    and a.client_id = l.client_id and a.starts_at = l.at
                  join appointment n on n.client_id = l.client_id and n.status <> 'cancelled'
                                    and n.starts_at > l.at
                                    and n.starts_at < a.ends_at + interval '14 days')::int as back`);
      const [notes] = await db.execute<{ due: number; in_time: number }>(sql`
        select count(*)::int as due,
               count(n.id) filter (where n.created_at <= a.ends_at + interval '24 hours')::int
                 as in_time
          from appointment a
          join service s on s.id = a.service_id
          left join session_note n on n.appointment_id = a.id
         where ${mine} and a.status = 'done' and s.kind in ('physio', 'strength')
           and a.ends_at <= ${until}::timestamptz - interval '24 hours'`);
      const scoreOf = (order: 'asc' | 'desc') => sql`(
        select n.pain from session_note n
          join appointment a on a.id = n.appointment_id
         where n.staff_id = ${person.id} and n.client_id = c.client_id and n.pain is not null
           and a.branch_id = ${koramangala} and a.starts_at < ${until}::timestamptz
         order by a.starts_at ${order === 'asc' ? sql`asc` : sql`desc`} limit 1)`;
      const [pain] = await db.execute<{ clients: number; total: number }>(sql`
        select count(*)::int as clients,
               coalesce(sum(${scoreOf('asc')} - ${scoreOf('desc')}), 0)::int as total
          from (select n.client_id
                  from session_note n
                  join appointment a on a.id = n.appointment_id
                 where n.staff_id = ${person.id} and n.pain is not null
                   and a.branch_id = ${koramangala} and a.starts_at < ${until}::timestamptz
                 group by n.client_id
                having count(*) >= 2 and max(a.starts_at) >= ${since}::timestamptz) c`);

      expect(person.figures, person.name).toEqual({
        workedMin: visits?.worked,
        clients: visits?.clients,
        showUp: { part: visits?.came, of: (visits?.came ?? 0) + (visits?.missed ?? 0) },
        bookAgain: { part: again?.back, of: again?.seen },
        painDrop: { clients: pain?.clients, total: pain?.total },
        notesOnTime: { part: notes?.in_time, of: notes?.due },
      });
      expect(person.figures.workedMin, person.name).toBeGreaterThan(0);
      expect(person.figures.bookAgain.of).toBe(person.figures.clients);
    }

    // The sample story: physios record pain, and only physios and coaches keep notes.
    const [physio, coach, massage] = picked;
    expect(physio?.figures.painDrop?.clients).toBeGreaterThan(5);
    expect(physio?.figures.notesOnTime.of).toBeGreaterThan(10);
    expect(coach?.figures.painDrop).toEqual({ total: 0, clients: 0 });
    expect(coach?.figures.notesOnTime.of).toBeGreaterThan(10);
    expect(massage?.figures.notesOnTime).toEqual({ part: 0, of: 0 });
  });

  it('a physio or coach may ask for their own figures and nobody else', async () => {
    const koramangala = await branchOf('koramangala');
    const team = await teamFigures(db, owner, koramangala, 30, now);
    const physio = team.find((person) => person.title === 'Physiotherapist');
    const coach = team.find((person) => person.title === 'Strength coach');
    if (!physio || !coach) throw new Error('Fill the database first: pnpm demo:reset');

    // Everyone in the sample works at one branch, so their own figures are the branch's.
    const asPhysio = testUser('physio', [koramangala], physio.id);
    expect(await personFigures(db, asPhysio, physio.id, 30, now)).toEqual(physio.figures);
    await expect(personFigures(db, asPhysio, coach.id, 30, now)).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    const asCoach = testUser('coach', [koramangala], coach.id);
    expect(await personFigures(db, asCoach, coach.id, 30, now)).toEqual(coach.figures);
    await expect(personFigures(db, asCoach, physio.id, 30, now)).rejects.toBeInstanceOf(
      AccessDeniedError,
    );

    // The owner may ask for anyone; a manager only for people of their own branch.
    expect(await personFigures(db, owner, physio.id, 30, now)).toEqual(physio.figures);
    const manager = testUser('branch_manager', [koramangala]);
    expect(await personFigures(db, manager, coach.id, 30, now)).toEqual(coach.figures);
    const elsewhere = testUser('branch_manager', [await branchOf('whitefield')]);
    await expect(personFigures(db, elsewhere, physio.id, 30, now)).rejects.toBeInstanceOf(
      AccessDeniedError,
    );
    for (const role of ['front_desk', 'marketing'] as const) {
      await expect(
        personFigures(db, testUser(role, [koramangala], physio.id), physio.id, 30, now),
      ).rejects.toBeInstanceOf(AccessDeniedError);
    }
  });

  it('the branch average is the Team screen\u2019s own, and a physio may read it for their branch', async () => {
    const koramangala = await branchOf('koramangala');
    const whitefield = await branchOf('whitefield');
    const team = await teamFigures(db, owner, koramangala, 30, now);
    const physio = team.find((person) => person.title === 'Physiotherapist');
    if (!physio) throw new Error('Fill the database first: pnpm demo:reset');

    const forOwner = await branchAverage(db, owner, koramangala, 30, now);
    expect(forOwner.people).toBe(team.length);
    expect(forOwner.figures).toEqual(averageFigures(team.map((person) => person.figures)));

    const asPhysio = testUser('physio', [koramangala], physio.id);
    expect(await branchAverage(db, asPhysio, koramangala, 30, now)).toEqual(forOwner);
    await expect(branchAverage(db, asPhysio, whitefield, 30, now)).rejects.toBeInstanceOf(
      AccessDeniedError,
    );

    const asCoach = testUser('coach', [koramangala]);
    expect(await branchAverage(db, asCoach, koramangala, 30, now)).toEqual(forOwner);

    for (const role of ['front_desk', 'marketing'] as const) {
      await expect(
        branchAverage(db, testUser(role, [koramangala]), koramangala, 30, now),
      ).rejects.toBeInstanceOf(AccessDeniedError);
    }
    // With too few people an average would give a colleague away, so none is given.
    const few = await branchAverage(db, owner, koramangala, 30, now, {
      bookAgainDays: 14,
      noteHours: 24,
      noteKinds: ['physio', 'strength'],
      fewPeople: team.length + 1,
    });
    expect(few).toEqual({ people: team.length, figures: null });
  });

  it('the forecast starts from next Monday, a usual recent week and recent leads', async () => {
    const koramangala = await branchOf('koramangala');
    const forecast = await forecastInputs(db, owner, now);
    const mine = forecast.find((row) => row.branchId === koramangala);
    if (!mine) throw new Error('Fill the database first: pnpm demo:reset');
    expect(mine.weeks.map((week) => week.monday)).toEqual(
      [1, 2, 3, 4].map((ahead) => addDays(monday, 7 * ahead)),
    );

    const recentFrom = atIst(addDays(monday, -28)).toISOString();
    const recentTo = atIst(monday).toISOString();
    const [usual] = await db.execute<{ minutes: number }>(sql`
      select coalesce(sum(extract(epoch from a.ends_at - a.starts_at)) / 60, 0)::int as minutes
        from appointment a
        join service s on s.id = a.service_id
       where a.branch_id = ${koramangala} and s.kind = 'physio' and a.status <> 'cancelled'
         and a.starts_at >= ${recentFrom}::timestamptz and a.starts_at < ${recentTo}::timestamptz
         and extract(dow from a.starts_at at time zone 'Asia/Kolkata') <> 0`);
    expect(mine.usualMin).toBe(Math.round((usual?.minutes ?? 0) / 4));

    const [leads] = await db.execute<{ leads: number; booked: number }>(sql`
      select count(*)::int as leads,
             count(*) filter (where l.client_id in (
               select a.client_id from appointment a
                 join service s on s.id = a.service_id
                where a.first_visit and a.status <> 'cancelled' and s.kind = 'physio'))::int
               as booked
        from lead l
       where l.branch_id = ${koramangala}
         and l.first_message_at >= ${recentFrom}::timestamptz
         and l.first_message_at < ${recentTo}::timestamptz`);
    expect(mine.leadsPerWeek).toBe((leads?.leads ?? 0) / 4);
    expect(mine.bookShare).toBeCloseTo((leads?.booked ?? 0) / (leads?.leads ?? 1), 9);
    expect(mine.bookShare).toBeGreaterThan(0);
    expect(mine.bookShare).toBeLessThan(1);

    const [people] = await db.execute<{ people: number; minutes: number }>(sql`
      select count(distinct r.staff_id)::int as people,
             sum(r.end_min - r.start_min)::int as minutes
        from roster r
       where r.branch_id = ${koramangala} and r.weekday between 1 and 6
         and r.staff_id in (select ss.staff_id from staff_service ss
                              join service s on s.id = ss.service_id where s.kind = 'physio')`);
    expect(mine.people).toBe(people?.people);
    for (const week of mine.weeks) expect(week.availableMin).toBe(people?.minutes);
    // A new client comes somewhere between once a fortnight and three times a week.
    expect(mine.newClientMinPerWeek).toBeGreaterThan(30);
    expect(mine.newClientMinPerWeek).toBeLessThan(180);
  });

  it('the next free time at each branch is a working day, not in the past', async () => {
    const free = await nextFreeTimes(db, owner, now);
    const branches = await branchFullness(db, owner, monday);
    for (const place of branches) {
      const time = free.get(place.branchId);
      expect(time, place.name).toBeTruthy();
      if (!time) continue;
      expect(time.day >= today).toBe(true);
      expect(weekdayOf(time.day)).not.toBe(0);
      expect(atIst(time.day, time.startMin).getTime()).toBeGreaterThan(now.getTime());
    }
  });
});
