import { sql } from 'drizzle-orm';
import { afterAll, describe, expect, it } from 'vitest';
import type { Db } from '@/db';
import { localTestDb } from '@/db/testing';
import { AccessDeniedError, type CurrentUser, type Role } from '@/modules/access';
import { marketingReport } from './queries';
import { funnelSteps, judgeAds, PERIODS, SOURCES, whatToDo } from './rules';

/**
 * Every figure on the Marketing screen against a count or sum written a second, plainer way:
 * the period edges are worked out by Postgres in India time, the steps by the position of the
 * stage in a list, and package value by a join. Reads only.
 */
const local = localTestDb();

const as = (role: Role): CurrentUser => {
  const person = { id: 'x', fullName: role, role, title: role, branchIds: [] };
  return { actor: person, staff: person, role, viewingAs: false };
};

/** A type, not an interface: a row from `db.execute` must be usable as a plain record. */
type PlainSteps = {
  chats: number;
  qualified: number;
  booked: number;
  came_in: number;
  paid: number;
  value: string;
};

describe.skipIf(!local)('marketing figures, against the database', () => {
  const db = local?.db as Db;
  const now = new Date();
  const at = now.toISOString();
  afterAll(async () => {
    await local?.close();
  });

  /** Leads of the last `days` India days, with how far along the list of stages each one is. */
  const leads = (days: number) => sql`
    select l.*, array_position(array['new', 'qualified', 'booked', 'came_in', 'bought'], l.stage::text) as step
      from lead l
     where (l.first_message_at at time zone 'Asia/Kolkata')::date
           between (${at}::timestamptz at time zone 'Asia/Kolkata')::date - ${days - 1}::int
               and (${at}::timestamptz at time zone 'Asia/Kolkata')::date`;
  const steps = sql`
    count(*)::int as chats,
    count(*) filter (where step >= 2)::int as qualified,
    count(*) filter (where step >= 3)::int as booked,
    count(*) filter (where step >= 4)::int as came_in,
    count(*) filter (where step = 5)::int as paid`;
  /** What the clients of those leads bought after they first wrote, one row per package. */
  const sold = (days: number) => sql`
    select p.source, p.ad_id, cp.price_paise
      from (${leads(days)}) p
      join client_package cp on cp.client_id = p.client_id and cp.sold_at >= p.first_message_at`;
  const spent = (days: number) => sql`
    select d.ad_id, d.spend_paise
      from ad_day d
     where d.date_start between (${at}::timestamptz at time zone 'Asia/Kolkata')::date - ${days - 1}::int
                            and (${at}::timestamptz at time zone 'Asia/Kolkata')::date`;

  describe.each(PERIODS)('over %i days', (days) => {
    it('counts each step of the funnel, and its cost, the way a plain query does', async () => {
      const report = await marketingReport(db, as('marketing'), { days }, now);
      const [plain] = await db.execute<PlainSteps & { spend: string }>(sql`
        select ${steps},
               (select coalesce(sum(spend_paise), 0) from (${spent(days)}) s) as spend,
               (select coalesce(sum(price_paise), 0) from (${sold(days)}) v
                 where v.source = 'meta_ad') as value
          from (${leads(days)}) p
         where p.source = 'meta_ad'`);
      if (!plain) throw new Error('no row');
      expect(report.funnel).toEqual({
        spendPaise: Number(plain.spend),
        valuePaise: Number(plain.value),
        chats: plain.chats,
        qualified: plain.qualified,
        booked: plain.booked,
        cameIn: plain.came_in,
        paid: plain.paid,
      });
      // The funnel narrows, and it is not empty.
      const people = funnelSteps(report.funnel).map((step) => step.people);
      expect([...people].sort((a, b) => b - a)).toEqual(people);
      expect(report.funnel.chats).toBeGreaterThan(100);
      expect(report.funnel.spendPaise).toBeGreaterThan(0);

      // Cost of each step: spend ÷ people, to the nearest rupee, worked out by Postgres.
      const [costs] = await db.execute<Record<string, string | null>>(sql`
        select round(${plain.spend}::numeric / nullif(${plain.chats}::int, 0) / 100) * 100 as chats,
               round(${plain.spend}::numeric / nullif(${plain.qualified}::int, 0) / 100) * 100 as qualified,
               round(${plain.spend}::numeric / nullif(${plain.booked}::int, 0) / 100) * 100 as booked,
               round(${plain.spend}::numeric / nullif(${plain.came_in}::int, 0) / 100) * 100 as "cameIn",
               round(${plain.spend}::numeric / nullif(${plain.paid}::int, 0) / 100) * 100 as paid`);
      for (const step of funnelSteps(report.funnel)) {
        const cost = costs?.[step.key];
        expect(step.eachPaise, step.key).toBe(
          cost === null || cost === undefined ? null : Number(cost),
        );
      }
    });

    it("gives each ad's row the way a plain query does", async () => {
      const report = await marketingReport(db, as('owner'), { days }, now);
      const plain = await db.execute<
        PlainSteps & {
          name: string;
          spend: string;
          client_cost: string | null;
          times_back: string | null;
        }
      >(sql`
        with got as (
          select p.ad_id, ${steps} from (${leads(days)}) p where p.source = 'meta_ad' group by p.ad_id
        ), paid as (
          select s.ad_id, sum(s.spend_paise) as spend from (${spent(days)}) s group by s.ad_id
        ), took as (
          select v.ad_id, sum(v.price_paise) as value from (${sold(days)}) v
           where v.source = 'meta_ad' group by v.ad_id
        )
        select a.name,
               coalesce(paid.spend, 0) as spend,
               coalesce(got.chats, 0) as chats,
               coalesce(got.qualified, 0) as qualified,
               coalesce(got.booked, 0) as booked,
               coalesce(got.came_in, 0) as came_in,
               coalesce(got.paid, 0) as paid,
               coalesce(took.value, 0) as value,
               round(paid.spend::numeric / nullif(got.paid, 0) / 100) * 100 as client_cost,
               round(coalesce(took.value, 0)::numeric / nullif(paid.spend, 0), 1) as times_back
          from ad a
          left join got on got.ad_id = a.id
          left join paid on paid.ad_id = a.id
          left join took on took.ad_id = a.id
         where coalesce(paid.spend, 0) > 0 or coalesce(got.chats, 0) > 0
         order by a.name`);
      expect(plain.length).toBeGreaterThan(0);
      expect(
        report.ads
          .filter((item) => item.id !== null)
          .map((item) => ({
            name: item.name,
            spendPaise: item.spendPaise,
            chats: item.chats,
            qualified: item.qualified,
            booked: item.booked,
            cameIn: item.cameIn,
            paid: item.paid,
            valuePaise: item.valuePaise,
          })),
      ).toEqual(
        plain.map((row) => ({
          name: row.name,
          spendPaise: Number(row.spend),
          chats: row.chats,
          qualified: row.qualified,
          booked: row.booked,
          cameIn: row.came_in,
          paid: row.paid,
          valuePaise: Number(row.value),
        })),
      );

      // The two worked-out columns: cost to win one client, and the return.
      const judged = judgeAds(report.ads);
      for (const row of plain) {
        const mine = judged.find((item) => item.name === row.name);
        expect(mine?.clientCostPaise, row.name).toBe(
          row.client_cost === null ? null : Number(row.client_cost),
        );
        expect(mine?.timesBack, row.name).toBe(
          row.times_back === null ? null : Number(row.times_back),
        );
      }

      // The ads rows add up to the funnel: nobody is counted twice or left out.
      const total = (pick: (item: (typeof report.ads)[number]) => number) =>
        report.ads.reduce((sum, item) => sum + pick(item), 0);
      expect(total((item) => item.spendPaise)).toBe(report.funnel.spendPaise);
      expect(total((item) => item.chats)).toBe(report.funnel.chats);
      expect(total((item) => item.paid)).toBe(report.funnel.paid);
      expect(total((item) => item.valuePaise)).toBe(report.funnel.valuePaise);
    });

    it("gives each source's row the way a plain query does", async () => {
      const report = await marketingReport(db, as('marketing'), { days }, now);
      const plain = await db.execute<{
        source: string;
        leads: number;
        paid: number;
        value: string;
      }>(
        sql`
        select p.source::text as source,
               count(*)::int as leads,
               count(*) filter (where p.step = 5)::int as paid,
               (select coalesce(sum(v.price_paise), 0) from (${sold(days)}) v
                 where v.source = p.source) as value
          from (${leads(days)}) p
         group by p.source`,
      );
      expect(report.sources.map((row) => row.source)).toEqual([...SOURCES]);
      for (const row of report.sources) {
        const same = plain.find((item) => item.source === row.source);
        expect(row, row.source).toEqual({
          source: row.source,
          leads: same?.leads ?? 0,
          paid: same?.paid ?? 0,
          valuePaise: Number(same?.value ?? 0),
        });
      }
      expect(report.sources.reduce((sum, row) => sum + row.leads, 0)).toBe(
        plain.reduce((sum, row) => sum + row.leads, 0),
      );
    });
  });

  it('tells the story of the sample ads from the figures alone', async () => {
    const report = await marketingReport(db, as('owner'), { days: 30 }, now);
    const judged = judgeAds(report.ads);
    const verdicts = judged.map((item) => item.verdict);
    expect(verdicts.filter((verdict) => verdict === 'best')).toHaveLength(1);
    expect(verdicts).toContain('poor');
    const idle = judged.find((item) => item.verdict === 'none');
    expect(idle?.chats).toBeGreaterThan(0);
    expect(idle?.paid).toBe(0);
    expect(whatToDo(judged, report.sources).map((advice) => advice.key)).toEqual([
      'move',
      'pause',
      'push',
    ]);
  });

  it('is only for people who may open Marketing', async () => {
    for (const role of ['front_desk', 'branch_manager', 'physio', 'coach'] as const) {
      await expect(marketingReport(db, as(role), { days: 30 }, now)).rejects.toBeInstanceOf(
        AccessDeniedError,
      );
    }
  });
});
