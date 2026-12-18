import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { addDays } from '@/lib/ist';
import { assertCan, inBranch, AccessDeniedError, type CurrentUser } from '@/modules/access';
import { getSettings } from '@/modules/settings';

/**
 * The Packages screen: every package a branch has sold, sorted into the four lists the desk
 * works from, and what the branch still owes its clients in sessions already paid for.
 *
 * Definitions, used everywhere a figure about packages is shown:
 * - "Sessions" are the services booked with a person. Months of a plan are not sessions.
 * - A package is **live** from its first day to its last day while something in it is not yet
 *   given: a session not yet finished, or (for a plan that runs by the calendar) days still to run.
 * - **Ends soon**: live, and its last day is within the "ends soon" setting.
 * - **Gone quiet**: live with sessions still to book, and the client has had no visit for the
 *   "gone quiet" setting and has none booked.
 * - **Finished**: its last day passed, or its last session was given, in the last 30 days.
 *   "Renewed" says whether the client has another live package.
 * - **Owed**: the part of the price not yet delivered. A session is worth its line price divided
 *   by the sessions in the line; a plan is worth its line price spread evenly over its days.
 */

/** Each kind of service as it is named on a chart of money. */
export const KIND_NAME: Record<string, string> = {
  physio: 'Physiotherapy',
  massage: 'Sports massage',
  strength: 'Strength',
  running: 'Running plans',
  nutrition: 'Nutrition plans',
};

export const PACKAGE_TABS = ['active', 'ending', 'quiet', 'finished'] as const;
export type PackageTab = (typeof PACKAGE_TABS)[number];

export interface PackageRow {
  id: string;
  clientId: string;
  clientName: string;
  name: string;
  pricePaise: number;
  expiresOn: string;
  /** Sessions not yet used or booked, and the number sold. */
  left: number;
  total: number;
  /** Sessions booked for a day still to come. */
  booked: number;
  owedPaise: number;
  lastVisit: string | null;
  nextVisit: string | null;
  /** Only on the Finished list: the client has another live package. */
  renewed: boolean;
}

export interface PackageBoard {
  counts: Record<PackageTab, number>;
  rows: PackageRow[];
  /** Money collected for sessions and plan days not yet given, on live packages. */
  owedPaise: number;
  /** Of the Finished list, how many clients have not bought again, and what they last paid. */
  notRenewed: { count: number; valuePaise: number };
  /** What the sessions left on "gone quiet" packages are worth. */
  quietPaise: number;
  /** What the "ends soon" packages cost when they were bought: what renewing them would bring. */
  endingPaise: number;
  /** Live packages by the week their last day falls in, for the next 8 weeks. */
  endingByWeek: { weekStart: string; count: number; valuePaise: number }[];
  /** What is owed, by kind of service. */
  owedByKind: { kind: string; name: string; owedPaise: number }[];
  endingDays: number;
  quietDays: number;
}

/**
 * One row per package of the branch(es), with what is left of it worked out from the ledger.
 * `branch` is a branch id, or null for every branch.
 */
function packageState(branch: string | null, today: string, quietDays: number): SQL {
  const quietFrom = addDays(today, -quietDays);
  return sql`
    with line as (
      select ce.client_package_id, ce.service_id,
             sum(ce.delta) filter (where ce.kind in ('grant', 'adjust'))::int as total,
             count(*) filter (where ce.kind = 'use')::int as used,
             sum(ce.delta)::int as open
        from credit_entry ce
        join client_package cp on cp.id = ce.client_package_id
       where ${branch === null ? sql`true` : sql`cp.branch_id = ${branch}`}
       group by ce.client_package_id, ce.service_id
    ), valued as (
      select l.client_package_id, s.kind, s.bookable, l.total, l.used, l.open,
             coalesce(i.line_price_paise::numeric / nullif(i.quantity, 0), s.price_paise) as unit_paise,
             cp.starts_on, cp.expires_on
        from line l
        join client_package cp on cp.id = l.client_package_id
        join service s on s.id = l.service_id
        left join package_type_item i
               on i.package_type_id = cp.package_type_id and i.service_id = l.service_id
    ), pack as (
      select v.client_package_id as id,
             coalesce(sum(v.total) filter (where v.bookable), 0)::int as total,
             coalesce(sum(v.open) filter (where v.bookable), 0)::int as open,
             coalesce(sum(v.total - v.used) filter (where v.bookable), 0)::int as not_given,
             coalesce(sum(case
               when v.bookable then (v.total - v.used) * v.unit_paise
               else v.total * v.unit_paise
                    * greatest(0, (v.expires_on - greatest(${today}::date, v.starts_on)) + 1)
                    / greatest(1, (v.expires_on - v.starts_on) + 1)
             end), 0)::bigint as owed_paise
        from valued v
       group by v.client_package_id
    ), state as (
      select cp.id, cp.client_id, cp.branch_id, cp.name, cp.price_paise, cp.starts_on,
             cp.expires_on, p.total, p.open, p.not_given, p.owed_paise,
             (cp.expires_on >= ${today}::date and p.owed_paise > 0) as live,
             (select max(a.starts_at) from appointment a
               where a.client_id = cp.client_id and a.status in ('done', 'in_session', 'arrived')
                 and a.starts_at < now()) as last_visit,
             (select min(a.starts_at) from appointment a
               where a.client_id = cp.client_id and a.status = 'booked'
                 and a.starts_at >= now()) as next_visit,
             (select max(ce.created_at) from credit_entry ce
               where ce.client_package_id = cp.id and ce.kind = 'use') as last_use
        from client_package cp
        join pack p on p.id = cp.id
       where ${branch === null ? sql`true` : sql`cp.branch_id = ${branch}`}
    ), sorted as (
      select s.*, c.full_name as client_name,
             (s.live and s.open > 0 and s.next_visit is null
               and (s.last_visit is null or s.last_visit < ${quietFrom}::date)
               and s.starts_on < ${quietFrom}::date) as quiet,
             (not s.live and (
               (s.expires_on < ${today}::date and s.expires_on >= ${today}::date - 30)
               or (s.expires_on >= ${today}::date and s.last_use >= ${today}::date - 30)
             )) as finished,
             exists (select 1 from client_package other
                      join pack op on op.id = other.id
                     where other.client_id = s.client_id and other.id <> s.id
                       and other.expires_on >= ${today}::date and op.owed_paise > 0) as renewed
        from state s
        join client c on c.id = s.client_id
    )`;
}

interface StateRow extends Record<string, unknown> {
  id: string;
  client_id: string;
  client_name: string;
  name: string;
  price_paise: number;
  expires_on: string;
  total: number;
  open: number;
  not_given: number;
  owed_paise: string;
  last_day: string | null;
  next_day: string | null;
  renewed: boolean;
}

const TAB_FILTER = (tab: PackageTab, today: string, endingDays: number): SQL =>
  tab === 'active'
    ? sql`live`
    : tab === 'ending'
      ? sql`live and expires_on <= ${addDays(today, endingDays)}::date`
      : tab === 'quiet'
        ? sql`quiet`
        : sql`finished`;

const TAB_ORDER: Record<PackageTab, SQL> = {
  active: sql`expires_on, client_name`,
  ending: sql`expires_on, client_name`,
  quiet: sql`last_visit nulls first, client_name`,
  finished: sql`renewed, expires_on desc, client_name`,
};

export async function packageBoard(
  db: Db | Tx,
  user: CurrentUser,
  input: { branchId: string | null; tab: PackageTab; today: string; limit?: number },
): Promise<PackageBoard> {
  assertCan(user, 'packages.view');
  if (input.branchId === null ? user.role !== 'owner' : !inBranch(user, input.branchId)) {
    throw new AccessDeniedError('packages.view');
  }
  const settings = await getSettings();
  const endingDays = settings['packages.ending_soon_days'];
  const quietDays = settings['clients.quiet_days'];
  const { today } = input;
  const state = packageState(input.branchId, today, quietDays);
  const endingBy = addDays(today, endingDays);

  const [totals] = await db.execute<{
    active: number;
    ending: number;
    quiet: number;
    finished: number;
    owed: string;
    quiet_paise: string;
    ending_paise: string;
    lapsed: number;
    lapsed_paise: string;
  }>(sql`${state}
    select count(*) filter (where live)::int as active,
           count(*) filter (where live and expires_on <= ${endingBy}::date)::int as ending,
           count(*) filter (where quiet)::int as quiet,
           count(*) filter (where finished)::int as finished,
           coalesce(sum(owed_paise) filter (where live), 0) as owed,
           coalesce(sum(owed_paise) filter (where quiet), 0) as quiet_paise,
           coalesce(sum(price_paise) filter (where live and expires_on <= ${endingBy}::date), 0)
             as ending_paise,
           count(distinct client_id) filter (where finished and not renewed)::int as lapsed,
           coalesce(sum(price_paise) filter (where finished and not renewed), 0) as lapsed_paise
      from sorted`);

  const found = await db.execute<StateRow>(sql`${state}
    select id, client_id, client_name, name, price_paise, expires_on::text as expires_on, total,
           open, not_given, owed_paise, renewed,
           (last_visit at time zone 'Asia/Kolkata')::date::text as last_day,
           (next_visit at time zone 'Asia/Kolkata')::date::text as next_day
      from sorted
     where ${TAB_FILTER(input.tab, today, endingDays)}
     order by ${TAB_ORDER[input.tab]}
     limit ${input.limit ?? 100}`);

  const weeks = await db.execute<{ week_start: string; count: number; value: string }>(sql`${state}
    select (date_trunc('week', expires_on::timestamp))::date::text as week_start,
           count(*)::int as count, coalesce(sum(price_paise), 0) as value
      from sorted
     where live and expires_on < ${addDays(today, 56)}::date
     group by 1 order by 1`);

  const kinds = await db.execute<{ kind: string; owed: string }>(sql`${state}
    select v.kind::text as kind,
           coalesce(sum(case
             when v.bookable then (v.total - v.used) * v.unit_paise
             else v.total * v.unit_paise
                  * greatest(0, (v.expires_on - greatest(${today}::date, v.starts_on)) + 1)
                  / greatest(1, (v.expires_on - v.starts_on) + 1)
           end), 0)::bigint as owed
      from valued v
      join sorted s on s.id = v.client_package_id and s.live
     group by v.kind order by 2 desc`);

  return {
    counts: {
      active: totals?.active ?? 0,
      ending: totals?.ending ?? 0,
      quiet: totals?.quiet ?? 0,
      finished: totals?.finished ?? 0,
    },
    rows: [...found].map((row) => ({
      id: row.id,
      clientId: row.client_id,
      clientName: row.client_name,
      name: row.name,
      pricePaise: row.price_paise,
      expiresOn: row.expires_on,
      left: row.open,
      total: row.total,
      booked: Math.max(0, row.not_given - row.open),
      owedPaise: Number(row.owed_paise),
      lastVisit: row.last_day,
      nextVisit: row.next_day,
      renewed: row.renewed,
    })),
    owedPaise: Number(totals?.owed ?? 0),
    notRenewed: { count: totals?.lapsed ?? 0, valuePaise: Number(totals?.lapsed_paise ?? 0) },
    quietPaise: Number(totals?.quiet_paise ?? 0),
    endingPaise: Number(totals?.ending_paise ?? 0),
    endingByWeek: [...weeks].map((row) => ({
      weekStart: row.week_start,
      count: row.count,
      valuePaise: Number(row.value),
    })),
    owedByKind: [...kinds].map((row) => ({
      kind: row.kind,
      name: KIND_NAME[row.kind] ?? row.kind,
      owedPaise: Number(row.owed),
    })),
    endingDays,
    quietDays,
  };
}
