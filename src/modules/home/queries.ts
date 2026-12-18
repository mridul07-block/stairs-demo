import 'server-only';
import { sql } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { addDays, atIst, dayRange, istDay, mondayOf } from '@/lib/ist';
import { assertCan, type CurrentUser } from '@/modules/access';
import { CAPACITY_DEFAULTS, type ServiceKind } from '@/modules/capacity';
import { span, unansweredLeads } from '@/modules/leads';
import { daySummary, filled, summaryValues, type DaySummary } from '@/modules/messaging';
import { KIND_NAME, packageBoard } from '@/modules/packages';
import { LATE_AFTER_MIN } from '@/modules/scheduling';
import {
  lastMonthStart,
  OTHER_KEY,
  shareOut,
  type DayMoney,
  type HourCell,
  type MoneyPart,
  type RiskInput,
  type TodayVisits,
} from './rules';

/*
 * Reads for the owner's Home: every branch together, counted by the database. No list of visits
 * or payments is loaded. Only the owner may call any of these.
 *
 * How each figure is defined (queries.db.test.ts checks them against plain SQL):
 * - A day is a day in India. "Today" runs from midnight to midnight there.
 * - Money received is every payment by the time it was received: for a package, for a visit paid
 *   on its own, or for a fee.
 * - A visit belongs to the day it starts on. "Late" is booked, not checked in, and more than
 *   `LATE_AFTER_MIN` minutes past its time: the same rule the Today screen and the calendar use.
 * - A new lead belongs to the day of their first message.
 * - Hours available and booked mean what they mean on the Team screen (see the capacity module):
 *   rostered hours of the people who give that kind of service, less leave; and visits for that
 *   kind of service that are not cancelled.
 *
 * NO HEALTH DATA HERE: nothing in this file reads a client's need, form answers, notes or pain.
 */

export interface TodayFigures extends TodayVisits {
  day: string;
  receivedPaise: number;
  newLeads: number;
}

/** Today so far, all branches: visits by where they stand, money received and new leads. */
export async function todayFigures(
  db: Db | Tx,
  user: CurrentUser,
  now = new Date(),
): Promise<TodayFigures> {
  assertCan(user, 'home.view');
  const day = istDay(now);
  const [from, to] = dayRange(day).map((at) => at.toISOString());
  const lateBefore = new Date(now.getTime() - LATE_AFTER_MIN * 60_000).toISOString();
  const [row] = await db.execute<{
    done: number;
    here: number;
    to_come: number;
    late: number;
    missed: number;
    cancelled: number;
    received: string;
    leads: number;
  }>(sql`
    select count(*) filter (where status = 'done')::int as done,
           count(*) filter (where status in ('arrived', 'in_session'))::int as here,
           count(*) filter (
             where status = 'booked' and starts_at >= ${lateBefore}::timestamptz)::int as to_come,
           count(*) filter (
             where status = 'booked' and starts_at < ${lateBefore}::timestamptz)::int as late,
           count(*) filter (where status = 'no_show')::int as missed,
           count(*) filter (where status = 'cancelled')::int as cancelled,
           (select coalesce(sum(amount_paise), 0) from payment
             where received_at >= ${from}::timestamptz
               and received_at < ${to}::timestamptz)::bigint as received,
           (select count(*) from lead
             where first_message_at >= ${from}::timestamptz
               and first_message_at < ${to}::timestamptz)::int as leads
      from appointment
     where starts_at >= ${from}::timestamptz and starts_at < ${to}::timestamptz`);
  return {
    day,
    done: row?.done ?? 0,
    here: row?.here ?? 0,
    toCome: row?.to_come ?? 0,
    late: row?.late ?? 0,
    missed: row?.missed ?? 0,
    cancelled: row?.cancelled ?? 0,
    receivedPaise: Number(row?.received ?? 0),
    newLeads: row?.leads ?? 0,
  };
}

export interface FeesDue {
  count: number;
  paise: number;
  /** The day in India the oldest of them was charged. */
  oldestDay: string | null;
}

/** Late-cancellation and no-show fees not yet paid or waived, all branches. */
export async function feesDue(db: Db | Tx, user: CurrentUser): Promise<FeesDue> {
  assertCan(user, 'home.view');
  const [row] = await db.execute<{ count: number; paise: string; oldest: string | null }>(sql`
    select count(*)::int as count, coalesce(sum(amount_paise), 0)::bigint as paise,
           (min(created_at) at time zone 'Asia/Kolkata')::date::text as oldest
      from fee
     where status = 'due'`);
  return {
    count: row?.count ?? 0,
    paise: Number(row?.paise ?? 0),
    oldestDay: row?.oldest ?? null,
  };
}

/**
 * The four things that may cost money if nobody acts, all branches: packages about to end,
 * packages whose client has gone quiet, fees not collected and leads nobody has answered. The
 * package figures are the Packages screen's own (`packageBoard`), and the leads figure is the
 * Leads screen's (`unansweredLeads`), so Home can never disagree with them.
 */
export async function moneyAtRisk(
  db: Db | Tx,
  user: CurrentUser,
  now = new Date(),
): Promise<RiskInput> {
  assertCan(user, 'home.view');
  const today = istDay(now);
  // Only the totals are wanted, so no rows are asked for.
  const board = await packageBoard(db, user, { branchId: null, tab: 'ending', today, limit: 0 });
  const fees = await feesDue(db, user);
  const leads = await unansweredLeads(db, user, now);
  return {
    today,
    ending: { count: board.counts.ending, paise: board.endingPaise, days: board.endingDays },
    quiet: { count: board.counts.quiet, paise: board.quietPaise, days: board.quietDays },
    fees,
    leads: {
      count: leads.count,
      waited: leads.oldestWaitingMin === null ? null : span(leads.oldestWaitingMin),
    },
  };
}

/**
 * What came in on each day from the 1st of last month to today, for the running-total chart.
 * Days with nothing are left out; `monthMoney` in rules.ts fills them in.
 */
export async function moneyByDay(
  db: Db | Tx,
  user: CurrentUser,
  now = new Date(),
): Promise<DayMoney[]> {
  assertCan(user, 'home.view');
  const today = istDay(now);
  const start = atIst(lastMonthStart(today)).toISOString();
  const end = atIst(addDays(today, 1)).toISOString();
  const rows = await db.execute<{ day: string; paise: string }>(sql`
    select (received_at at time zone 'Asia/Kolkata')::date::text as day,
           sum(amount_paise)::bigint as paise
      from payment
     where received_at >= ${start}::timestamptz and received_at < ${end}::timestamptz
     group by 1
     order by 1`);
  return rows.map((row) => ({ day: row.day, paise: Number(row.paise) }));
}

export interface MoneySplit {
  /** The first and last day in India, both counted. */
  from: string;
  to: string;
  totalPaise: number;
  /** One part for each kind of service, one for fees, and "other". They add up to the total. */
  parts: MoneyPart[];
}

const FEES_KEY = 'fees';

/**
 * Money received in the last `days` days (today included), by kind of service. A visit paid on
 * its own belongs to its service. A package's money is shared between the services in it in
 * proportion to their line prices. Fees are a part of their own. Money for a package with no
 * priced line cannot be shared out and is "other".
 */
export async function moneyByKind(
  db: Db | Tx,
  user: CurrentUser,
  days: number,
  now = new Date(),
): Promise<MoneySplit> {
  assertCan(user, 'home.view');
  const to = istDay(now);
  const from = addDays(to, -(days - 1));
  const start = atIst(from).toISOString();
  const end = atIst(addDays(to, 1)).toISOString();
  const rows = await db.execute<{ kind: string | null; paise: string | null; total: string }>(sql`
    with paid as (
      select p.amount_paise, p.client_package_id, p.appointment_id, p.fee_id
        from payment p
       where p.received_at >= ${start}::timestamptz and p.received_at < ${end}::timestamptz
    ), lines as (
      select cp.id as client_package_id, sv.kind::text as kind, i.line_price_paise,
             sum(i.line_price_paise) over (partition by cp.id) as all_lines
        from client_package cp
        join package_type_item i on i.package_type_id = cp.package_type_id
        join service sv on sv.id = i.service_id
       where cp.id in (select client_package_id from paid where client_package_id is not null)
    ), split as (
      select sv.kind::text as kind, p.amount_paise::numeric as paise
        from paid p
        join appointment a on a.id = p.appointment_id
        join service sv on sv.id = a.service_id
      union all
      select l.kind, p.amount_paise::numeric * l.line_price_paise / l.all_lines
        from paid p
        join lines l on l.client_package_id = p.client_package_id
       where l.all_lines > 0
      union all
      select ${FEES_KEY}, p.amount_paise::numeric from paid p where p.fee_id is not null
    )
    select k.kind, k.paise::text as paise, t.total::text as total
      from (select coalesce(sum(amount_paise), 0) as total from paid) t
      left join (select kind, sum(paise) as paise from split group by kind) k on true
     order by k.kind`);
  const totalPaise = Number(rows[0]?.total ?? 0);
  const found = rows.flatMap((row) =>
    row.kind === null ? [] : [{ key: row.kind, exact: Number(row.paise ?? 0) }],
  );
  const loose = Math.max(0, totalPaise - found.reduce((sum, part) => sum + part.exact, 0));
  const exact = [...found, { key: OTHER_KEY, exact: loose }];
  const whole = shareOut(
    exact.map((part) => part.exact),
    totalPaise,
  );
  return {
    from,
    to,
    totalPaise,
    parts: exact.flatMap((part, index) => {
      const paise = whole[index] ?? 0;
      if (paise <= 0) return [];
      const name =
        part.key === FEES_KEY
          ? 'Late and no-show fees'
          : part.key === OTHER_KEY
            ? 'Other'
            : (KIND_NAME[part.key] ?? part.key);
      return [{ key: part.key, name, paise }];
    }),
  };
}

export interface BusyHours {
  /** The first and last day counted: whole weeks, Monday to Saturday. */
  from: string;
  to: string;
  weeks: number;
  /** One for each weekday and hour that has rostered hours or a visit. */
  cells: HourCell[];
}

/**
 * How booked each hour of each weekday was over the last `weeks` full weeks, all branches added
 * together, for one kind of service. A visit that runs across two hours counts in both, by the
 * minutes that fall in each.
 */
export async function busyHours(
  db: Db | Tx,
  user: CurrentUser,
  now = new Date(),
  kind: ServiceKind = 'physio',
  weeks: number = CAPACITY_DEFAULTS.recentWeeks,
): Promise<BusyHours> {
  assertCan(user, 'home.view');
  const thisMonday = mondayOf(istDay(now));
  const from = addDays(thisMonday, -7 * weeks);
  const start = atIst(from).toISOString();
  const end = atIst(thisMonday).toISOString();
  const rows =
    weeks <= 0
      ? []
      : await db.execute<{
          weekday: number;
          hour: number;
          available_min: number;
          booked_min: number;
        }>(sql`
    with days as (
      select ${from}::date + i as day
        from generate_series(0, ${weeks * 7 - 1}::int) as i
       where i % 7 < 6
    ), givers as (
      select distinct ss.staff_id
        from staff_service ss
        join service sv on sv.id = ss.service_id
        join staff s on s.id = ss.staff_id
       where sv.kind = ${kind} and s.active
    ), slots as (
      select r.staff_id, extract(isodow from d.day)::int as weekday, h as hour,
             (d.day + make_interval(mins => greatest(r.start_min, h * 60)))
               at time zone 'Asia/Kolkata' as starts_at,
             (d.day + make_interval(mins => least(r.end_min, h * 60 + 60)))
               at time zone 'Asia/Kolkata' as ends_at
        from roster r
        join branch b on b.id = r.branch_id and b.active
        join days d on extract(dow from d.day) = r.weekday
       cross join lateral generate_series(r.start_min / 60, (r.end_min - 1) / 60) as h
       where r.staff_id in (select staff_id from givers)
    ), open as (
      select sl.weekday, sl.hour,
             greatest(0, extract(epoch from sl.ends_at - sl.starts_at) / 60 - coalesce((
               select sum(extract(epoch from least(sl.ends_at, lv.ends_at)
                                             - greatest(sl.starts_at, lv.starts_at)) / 60)
                 from leave lv
                where lv.staff_id = sl.staff_id
                  and lv.starts_at < sl.ends_at and lv.ends_at > sl.starts_at), 0)) as minutes
        from slots sl
    ), available as (
      select weekday, hour, round(sum(minutes))::int as available_min
        from open
       group by weekday, hour
    ), visits as (
      select a.starts_at at time zone 'Asia/Kolkata' as s,
             a.ends_at at time zone 'Asia/Kolkata' as e
        from appointment a
        join service sv on sv.id = a.service_id
        join branch b on b.id = a.branch_id and b.active
       where sv.kind = ${kind} and a.status <> 'cancelled'
         and a.starts_at >= ${start}::timestamptz and a.starts_at < ${end}::timestamptz
         and extract(isodow from a.starts_at at time zone 'Asia/Kolkata') <= 6
    ), booked as (
      select extract(isodow from v.s)::int as weekday, h as hour,
             round(sum(extract(epoch from
               least(v.e, date_trunc('day', v.s) + make_interval(hours => h + 1))
               - greatest(v.s, date_trunc('day', v.s) + make_interval(hours => h))) / 60))::int
               as booked_min
        from visits v
       cross join lateral generate_series(
               extract(hour from v.s)::int,
               extract(hour from v.e - interval '1 microsecond')::int) as h
       group by 1, 2
    )
    select coalesce(av.weekday, bk.weekday)::int as weekday,
           coalesce(av.hour, bk.hour)::int as hour,
           coalesce(av.available_min, 0)::int as available_min,
           coalesce(bk.booked_min, 0)::int as booked_min
      from available av
      full join booked bk on bk.weekday = av.weekday and bk.hour = av.hour
     order by 1, 2`);
  return {
    from,
    to: addDays(thisMonday, -2),
    weeks,
    cells: rows.map((row) => ({
      weekday: row.weekday,
      hour: row.hour,
      availableMin: row.available_min,
      bookedMin: row.booked_min,
    })),
  };
}

export interface EveningSummary {
  summary: DaySummary;
  /** The message as the owner would read it on WhatsApp. */
  text: string;
}

/**
 * The owner's evening WhatsApp message as it would read if it were sent now: the same count and
 * the same words the timed job uses (`daySummary` and the `day_summary` message).
 */
export async function eveningSummary(
  db: Db | Tx,
  user: CurrentUser,
  now = new Date(),
): Promise<EveningSummary> {
  assertCan(user, 'home.view');
  const summary = await daySummary(db, istDay(now));
  return { summary, text: filled('day_summary', summaryValues(summary)) };
}
