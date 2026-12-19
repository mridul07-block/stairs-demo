import { sql } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import { localTestDb } from '@/db/testing';
import { addDays, istDay } from '@/lib/ist';
import { AccessDeniedError } from '@/modules/access';
import { testUser } from '@/modules/access/testing';
import { packageBoard } from './board';

/** The Packages figures against sums written a second, simpler way. Reads only. */
const local = localTestDb();

describe.skipIf(!local)('packages board, against the database', () => {
  const db = local?.db as Db;
  const today = istDay(new Date());
  const branchOf = async (slug: string) => {
    const [row] = await db.execute<{ id: string }>(sql`select id from branch where slug = ${slug}`);
    if (!row) throw new Error('Fill the database first: pnpm demo:reset');
    return row.id;
  };

  it('counts live packages the way a plain query does', async () => {
    const branchId = await branchOf('koramangala');
    const board = await packageBoard(db, testUser('owner'), { branchId, tab: 'active', today });
    const [plain] = await db.execute<{ live: number; ending: number }>(sql`
      with given as (
        select cp.id, cp.expires_on,
               coalesce(sum(ce.delta) filter (where ce.kind in ('grant', 'adjust') and s.bookable), 0)
               - count(*) filter (where ce.kind = 'use') as sessions_to_give,
               bool_or(not s.bookable) as has_plan
          from client_package cp
          join credit_entry ce on ce.client_package_id = cp.id
          join service s on s.id = ce.service_id
         where cp.branch_id = ${branchId} and cp.expires_on >= ${today}::date
         group by cp.id)
      select count(*) filter (where sessions_to_give > 0 or has_plan)::int as live,
             count(*) filter (where (sessions_to_give > 0 or has_plan)
                               and expires_on <= ${addDays(today, board.endingDays)}::date)::int as ending
        from given`);
    expect(board.counts.active).toBe(plain?.live);
    expect(board.counts.ending).toBe(plain?.ending);
    expect(board.counts.active).toBeGreaterThan(100);
    expect(board.counts.quiet).toBeLessThan(board.counts.active);
    expect(board.rows.length).toBeGreaterThan(0);
    const days = board.rows.map((row) => row.expiresOn);
    expect([...days].sort()).toEqual(days);
  });

  it('values a sessions-only package at its unused sessions', async () => {
    const branchId = await branchOf('koramangala');
    const board = await packageBoard(db, testUser('owner'), {
      branchId,
      tab: 'active',
      today,
      limit: 1000,
    });
    const tens = board.rows.filter((row) => row.name === '10 physiotherapy sessions');
    expect(tens.length).toBeGreaterThan(10);
    for (const row of tens) {
      // ₹13,500 for 10: each session not yet given is worth ₹1,350.
      expect(row.owedPaise).toBe((row.left + row.booked) * 135_000);
      expect(row.left + row.booked).toBeLessThanOrEqual(row.total);
    }
    const sum = board.owedByKind.reduce((total, kind) => total + kind.owedPaise, 0);
    expect(Math.abs(sum - board.owedPaise)).toBeLessThan(board.owedByKind.length + 1);
  });

  it('keeps each list to its own rule', async () => {
    const branchId = await branchOf('ulsoor');
    const user = testUser('branch_manager', [branchId]);
    const ending = await packageBoard(db, user, { branchId, tab: 'ending', today });
    for (const row of ending.rows) {
      expect(row.expiresOn >= today).toBe(true);
      expect(row.expiresOn <= addDays(today, ending.endingDays)).toBe(true);
    }
    const quiet = await packageBoard(db, user, { branchId, tab: 'quiet', today });
    for (const row of quiet.rows) {
      expect(row.nextVisit).toBeNull();
      expect(row.left).toBeGreaterThan(0);
      if (row.lastVisit) expect(row.lastVisit < addDays(today, -quiet.quietDays + 1)).toBe(true);
    }
    const finished = await packageBoard(db, user, { branchId, tab: 'finished', today });
    expect(finished.rows.length).toBe(Math.min(100, finished.counts.finished));
    expect(finished.notRenewed.count).toBeLessThanOrEqual(finished.counts.finished);
  });

  it('refuses another branch, and all branches for anyone but the owner', async () => {
    const mine = await branchOf('ulsoor');
    const theirs = await branchOf('whitefield');
    const user = testUser('front_desk', [mine]);
    await expect(
      packageBoard(db, user, { branchId: theirs, tab: 'active', today }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(
      packageBoard(db, user, { branchId: null, tab: 'active', today }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    await expect(
      packageBoard(db, testUser('marketing'), { branchId: mine, tab: 'active', today }),
    ).rejects.toBeInstanceOf(AccessDeniedError);
    const all = await packageBoard(db, testUser('owner'), { branchId: null, tab: 'active', today });
    const one = await packageBoard(db, testUser('owner'), { branchId: mine, tab: 'active', today });
    // All branches together hold more than any single one.
    expect(all.counts.active).toBeGreaterThan(one.counts.active);
  });
});
