import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import { localTestDb } from '@/db/testing';
import { addDays, atIst, dayRange, istDay, mondayOf } from '@/lib/ist';
import { AccessDeniedError } from '@/modules/access';
import { testUser } from '@/modules/access/testing';
import { unansweredLeads } from '@/modules/leads';
import { packageBoard } from '@/modules/packages';
import {
  busyHours,
  eveningSummary,
  feesDue,
  moneyAtRisk,
  moneyByDay,
  moneyByKind,
  todayFigures,
} from './queries';
import { lastMonthStart, visitsPlanned } from './rules';

/**
 * Home's figures against counts written a second, simpler way. Reads only: nothing is added,
 * changed or removed.
 */
const local = localTestDb();

describe.skipIf(!local)('the owner’s Home, against the database', () => {
  const db = local?.db as Db;
  const now = new Date();
  const today = istDay(now);
  const owner = testUser('owner');
  const [dayFrom, dayTo] = dayRange(today).map((at) => at.toISOString());

  it('counts today’s visits, money and new leads the way a plain query does', async () => {
    const found = await todayFigures(db, owner, now);
    const [plain] = await db.execute<{ visits: number; done: number; cancelled: number }>(sql`
      select count(*) filter (where status <> 'cancelled')::int as visits,
             count(*) filter (where status = 'done')::int as done,
             count(*) filter (where status = 'cancelled')::int as cancelled
        from appointment
       where starts_at >= ${dayFrom}::timestamptz and starts_at < ${dayTo}::timestamptz`);
    const [money] = await db.execute<{ paise: string }>(sql`
      select coalesce(sum(amount_paise), 0)::bigint as paise from payment
       where received_at >= ${dayFrom}::timestamptz and received_at < ${dayTo}::timestamptz`);
    const [leads] = await db.execute<{ count: number }>(sql`
      select count(*)::int as count from lead
       where first_message_at >= ${dayFrom}::timestamptz
         and first_message_at < ${dayTo}::timestamptz`);
    expect(visitsPlanned(found)).toBe(plain?.visits);
    expect(found.done).toBe(plain?.done);
    expect(found.cancelled).toBe(plain?.cancelled);
    expect(found.receivedPaise).toBe(Number(money?.paise));
    expect(found.newLeads).toBe(leads?.count);
    expect(found.day).toBe(today);
  });

  it('adds up the fees nobody has paid or waived', async () => {
    const found = await feesDue(db, owner);
    const [plain] = await db.execute<{ count: number; paise: string }>(sql`
      select count(*)::int as count, coalesce(sum(amount_paise), 0)::bigint as paise
        from fee where status = 'due'`);
    expect(found.count).toBe(plain?.count);
    expect(found.paise).toBe(Number(plain?.paise));
    if (found.count > 0) expect(found.oldestDay).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('takes "money at risk" from the Packages and Leads screens’ own counts', async () => {
    const found = await moneyAtRisk(db, owner, now);
    const board = await packageBoard(db, owner, {
      branchId: null,
      tab: 'ending',
      today,
      limit: 0,
    });
    const leads = await unansweredLeads(db, owner, now);
    expect(found.ending.count).toBe(board.counts.ending);
    expect(found.ending.paise).toBe(board.endingPaise);
    expect(found.quiet.count).toBe(board.counts.quiet);
    expect(found.quiet.paise).toBe(board.quietPaise);
    expect(found.leads.count).toBe(leads.count);
    expect(found.fees).toEqual(await feesDue(db, owner));
  });

  it('adds up to every payment since the 1st of last month, day by day', async () => {
    const found = await moneyByDay(db, owner, now);
    const start = atIst(lastMonthStart(today)).toISOString();
    const [plain] = await db.execute<{ paise: string }>(sql`
      select coalesce(sum(amount_paise), 0)::bigint as paise from payment
       where received_at >= ${start}::timestamptz and received_at < ${dayTo}::timestamptz`);
    expect(found.reduce((sum, day) => sum + day.paise, 0)).toBe(Number(plain?.paise));
    expect(new Set(found.map((day) => day.day)).size).toBe(found.length);
    for (const day of found) {
      expect(day.day >= lastMonthStart(today) && day.day <= today).toBe(true);
    }
  });

  it('splits the last 30 days by service without losing or inventing a paisa', async () => {
    const found = await moneyByKind(db, owner, 30, now);
    const start = atIst(addDays(today, -29)).toISOString();
    const [plain] = await db.execute<{ paise: string; fees: string }>(sql`
      select coalesce(sum(amount_paise), 0)::bigint as paise,
             coalesce(sum(amount_paise) filter (where fee_id is not null), 0)::bigint as fees
        from payment
       where received_at >= ${start}::timestamptz and received_at < ${dayTo}::timestamptz`);
    expect(found.totalPaise).toBe(Number(plain?.paise));
    expect(found.parts.reduce((sum, part) => sum + part.paise, 0)).toBe(found.totalPaise);
    expect(found.parts.find((part) => part.key === 'fees')?.paise ?? 0).toBe(Number(plain?.fees));
    for (const part of found.parts) expect(Number.isInteger(part.paise)).toBe(true);
    expect(found.from).toBe(addDays(today, -29));
    expect(found.to).toBe(today);
  });

  it('counts every physiotherapy minute of the last four weeks once in the hour grid', async () => {
    const found = await busyHours(db, owner, now);
    const monday = mondayOf(today);
    const from = atIst(addDays(monday, -28)).toISOString();
    const to = atIst(monday).toISOString();
    const [plain] = await db.execute<{ minutes: number }>(sql`
      select coalesce(sum(extract(epoch from a.ends_at - a.starts_at)) / 60, 0)::int as minutes
        from appointment a
        join service sv on sv.id = a.service_id
        join branch b on b.id = a.branch_id and b.active
       where sv.kind = 'physio' and a.status <> 'cancelled'
         and a.starts_at >= ${from}::timestamptz and a.starts_at < ${to}::timestamptz
         and extract(isodow from a.starts_at at time zone 'Asia/Kolkata') <= 6`);
    expect(found.cells.reduce((sum, cell) => sum + cell.bookedMin, 0)).toBe(plain?.minutes);
    expect(found.weeks).toBe(4);
    expect(found.from).toBe(addDays(monday, -28));
    expect(found.cells.length).toBeGreaterThan(0);
    for (const cell of found.cells) {
      expect(cell.weekday).toBeGreaterThanOrEqual(1);
      expect(cell.weekday).toBeLessThanOrEqual(6);
      expect(cell.availableMin).toBeGreaterThanOrEqual(0);
    }
  });

  it('writes the evening message from the same count the timed job uses', async () => {
    const found = await eveningSummary(db, owner, now);
    const today_ = await todayFigures(db, owner, now);
    expect(found.summary.done).toBe(today_.done);
    expect(found.summary.collectedPaise).toBe(today_.receivedPaise);
    expect(found.text).toContain(`Visits done: ${found.summary.done}`);
    expect(found.text).not.toMatch(/\{\{|\}\}/);
  });

  it('is for the owner only', async () => {
    for (const role of ['branch_manager', 'front_desk', 'physio', 'coach', 'marketing'] as const) {
      const user = testUser(role);
      await expect(todayFigures(db, user, now)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(feesDue(db, user)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(moneyAtRisk(db, user, now)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(moneyByDay(db, user, now)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(moneyByKind(db, user, 30, now)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(busyHours(db, user, now)).rejects.toBeInstanceOf(AccessDeniedError);
      await expect(eveningSummary(db, user, now)).rejects.toBeInstanceOf(AccessDeniedError);
    }
  });
});
