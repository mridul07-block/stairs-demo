import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { addDays, atIst, istDay, mondayOf } from '@/lib/ist';
import { AccessDeniedError, assertCan, can, inBranch, type CurrentUser } from '@/modules/access';
import { freeTimes } from '@/modules/scheduling';
import { getSettings } from '@/modules/settings';
import {
  averageFigures,
  CAPACITY_DEFAULTS,
  type CapacityRules,
  type ForecastBranch,
  type PersonFigures,
} from './rules';

/**
 * Reads for the Team screen. Everything is added up by the database; no list of visits is ever
 * loaded. A week runs Monday to Saturday in India. Hours are counted for one kind of service at a
 * time (physiotherapy unless asked otherwise):
 *  - available: the rostered hours of the people who give that kind of service, less any leave
 *    that falls inside those hours;
 *  - booked: visits for that kind of service that are not cancelled (finished, under way, still
 *    to come, and no-shows, whose hour was kept for them).
 */

export type ServiceKind = 'physio' | 'massage' | 'strength' | 'nutrition' | 'running';

export interface BranchWeek {
  branchId: string;
  name: string;
  /** The Monday the week starts on. */
  monday: string;
  availableMin: number;
  bookedMin: number;
  /** People rostered for this kind of service that week. */
  people: number;
}

const list = (ids: readonly string[]): SQL =>
  sql.join(
    ids.map((id) => sql`${id}`),
    sql`, `,
  );

/** The branches this person may see figures for, in STAIRS's own order. */
async function seenBranches(
  db: Db | Tx,
  user: CurrentUser,
): Promise<{ id: string; name: string }[]> {
  assertCan(user, 'team.view');
  const rows = await db.execute<{ id: string; name: string }>(
    sql`select id, name from branch where active order by sort_order, name`,
  );
  return rows.filter((row) => inBranch(user, row.id));
}

/** Available and booked minutes for each branch and each of `weeks` weeks from a Monday. */
async function branchWeeks(
  db: Db | Tx,
  branchIds: readonly string[],
  input: { monday: string; weeks: number; kind: ServiceKind },
): Promise<BranchWeek[]> {
  if (branchIds.length === 0 || input.weeks <= 0) return [];
  const from = atIst(input.monday).toISOString();
  const to = atIst(addDays(input.monday, input.weeks * 7)).toISOString();
  const rows = await db.execute<{
    branch_id: string;
    name: string;
    monday: string;
    available_min: number;
    booked_min: number;
    people: number;
  }>(sql`
    with days as (
      select ${input.monday}::date + i as day, ${input.monday}::date + (i / 7) * 7 as monday
        from generate_series(0, ${input.weeks * 7 - 1}::int) as i
       where i % 7 < 6
    ), givers as (
      select distinct ss.staff_id
        from staff_service ss
        join service sv on sv.id = ss.service_id
        join staff s on s.id = ss.staff_id
       where sv.kind = ${input.kind} and s.active
    ), shifts as (
      select r.branch_id, r.staff_id, d.monday,
             (d.day + make_interval(mins => r.start_min)) at time zone 'Asia/Kolkata' as starts_at,
             (d.day + make_interval(mins => r.end_min)) at time zone 'Asia/Kolkata' as ends_at
        from roster r
        join days d on extract(dow from d.day) = r.weekday
       where r.staff_id in (select staff_id from givers) and r.branch_id in (${list(branchIds)})
    ), open as (
      select sh.branch_id, sh.staff_id, sh.monday,
             greatest(0, extract(epoch from sh.ends_at - sh.starts_at) / 60 - coalesce((
               select sum(extract(epoch from least(sh.ends_at, lv.ends_at)
                                             - greatest(sh.starts_at, lv.starts_at)) / 60)
                 from leave lv
                where lv.staff_id = sh.staff_id
                  and lv.starts_at < sh.ends_at and lv.ends_at > sh.starts_at), 0)) as minutes
        from shifts sh
    ), available as (
      select branch_id, monday, round(sum(minutes))::int as available_min,
             count(distinct staff_id)::int as people
        from open
       group by branch_id, monday
    ), booked as (
      select a.branch_id,
             date_trunc('week', a.starts_at at time zone 'Asia/Kolkata')::date as monday,
             round(sum(extract(epoch from a.ends_at - a.starts_at)) / 60)::int as booked_min
        from appointment a
        join service sv on sv.id = a.service_id
       where sv.kind = ${input.kind} and a.status <> 'cancelled'
         and a.branch_id in (${list(branchIds)})
         and a.starts_at >= ${from}::timestamptz and a.starts_at < ${to}::timestamptz
         and extract(isodow from a.starts_at at time zone 'Asia/Kolkata') <= 6
       group by 1, 2
    )
    select b.id as branch_id, b.name, av.monday::text as monday, av.available_min, av.people,
           coalesce(bk.booked_min, 0)::int as booked_min
      from available av
      join branch b on b.id = av.branch_id
      left join booked bk on bk.branch_id = av.branch_id and bk.monday = av.monday
     order by b.sort_order, b.name, av.monday`);
  return rows.map((row) => ({
    branchId: row.branch_id,
    name: row.name,
    monday: row.monday,
    availableMin: row.available_min,
    bookedMin: row.booked_min,
    people: row.people,
  }));
}

export interface BranchFullness {
  branchId: string;
  name: string;
  availableMin: number;
  bookedMin: number;
}

/**
 * How full each branch is in the week that starts on `week` (a Monday in India; any other day
 * means the week it falls in). The owner gets every branch that has rostered hours for this kind
 * of service; a branch manager only their own.
 */
export async function branchFullness(
  db: Db | Tx,
  user: CurrentUser,
  week: string,
  kind: ServiceKind = 'physio',
): Promise<BranchFullness[]> {
  const branches = await seenBranches(db, user);
  const rows = await branchWeeks(
    db,
    branches.map((item) => item.id),
    { monday: mondayOf(week), weeks: 1, kind },
  );
  return rows.map((row) => ({
    branchId: row.branchId,
    name: row.name,
    availableMin: row.availableMin,
    bookedMin: row.bookedMin,
  }));
}

export interface FreeTime {
  day: string;
  /** Minutes since midnight in India. */
  startMin: number;
}

/**
 * The next time a client could be booked in at each branch, for the first bookable service of
 * this kind, looking as far ahead as clients may book. Null: nothing is free in that time.
 */
export async function nextFreeTimes(
  db: Db | Tx,
  user: CurrentUser,
  now = new Date(),
  kind: ServiceKind = 'physio',
): Promise<Map<string, FreeTime | null>> {
  const branches = await seenBranches(db, user);
  const out = new Map<string, FreeTime | null>();
  const [offered] = await db.execute<{ id: string }>(
    sql`select id from service where kind = ${kind} and bookable and active
         order by sort_order limit 1`,
  );
  if (!offered) return out;
  const settings = await getSettings();
  const today = istDay(now);
  for (const place of branches) {
    let found: FreeTime | null = null;
    for (let ahead = 0; ahead <= settings['booking.days_ahead'] && !found; ahead += 1) {
      const day = addDays(today, ahead);
      const free = await freeTimes(db, { branchId: place.id, serviceId: offered.id, day }, now);
      const starts = free.flatMap((person) => person.starts);
      if (starts.length > 0) found = { day, startMin: Math.min(...starts) };
    }
    out.set(place.id, found);
  }
  return out;
}

/**
 * What the forecast is worked out from, for each branch the person may see: the weeks ahead
 * (starting next Monday), a usual week lately, new leads a week lately, the share of them who
 * booked a first visit for this kind of service, and the hours a new client takes a week.
 */
export async function forecastInputs(
  db: Db | Tx,
  user: CurrentUser,
  now = new Date(),
  kind: ServiceKind = 'physio',
  rules: Pick<CapacityRules, 'recentWeeks' | 'weeksAhead'> = CAPACITY_DEFAULTS,
): Promise<ForecastBranch[]> {
  const branches = await seenBranches(db, user);
  const ids = branches.map((item) => item.id);
  if (ids.length === 0) return [];
  const thisMonday = mondayOf(istDay(now));
  const recentFrom = addDays(thisMonday, -7 * rules.recentWeeks);
  const weeks = await branchWeeks(db, ids, {
    monday: recentFrom,
    weeks: rules.recentWeeks + 1 + rules.weeksAhead,
    kind,
  });
  const recentStart = atIst(recentFrom).toISOString();
  const recentEnd = atIst(thisMonday).toISOString();
  const leads = await db.execute<{ branch_id: string; leads: number; booked: number }>(sql`
    select l.branch_id, count(*)::int as leads,
           count(*) filter (where exists (
             select 1 from appointment a
               join service sv on sv.id = a.service_id
              where a.client_id = l.client_id and a.first_visit and a.status <> 'cancelled'
                and sv.kind = ${kind}))::int as booked
      from lead l
     where l.branch_id in (${list(ids)})
       and l.first_message_at >= ${recentStart}::timestamptz
       and l.first_message_at < ${recentEnd}::timestamptz
     group by l.branch_id`);
  // Clients who started early enough that their first `recentWeeks` weeks are all in the past.
  const startersFrom = atIst(addDays(recentFrom, -7 * rules.recentWeeks)).toISOString();
  const starters = await db.execute<{ branch_id: string; clients: number; minutes: number }>(sql`
    with firsts as (
      select a.branch_id, a.client_id, min(a.starts_at) as first_at
        from appointment a
        join service sv on sv.id = a.service_id
       where a.first_visit and a.status <> 'cancelled' and sv.kind = ${kind}
         and a.branch_id in (${list(ids)})
         and a.starts_at >= ${startersFrom}::timestamptz and a.starts_at < ${recentStart}::timestamptz
       group by a.branch_id, a.client_id
    )
    select f.branch_id, count(distinct f.client_id)::int as clients,
           round(sum(extract(epoch from v.ends_at - v.starts_at)) / 60)::int as minutes
      from firsts f
      join appointment v on v.client_id = f.client_id and v.status <> 'cancelled'
       and v.starts_at >= f.first_at
       and v.starts_at < f.first_at + make_interval(weeks => ${rules.recentWeeks}::int)
      join service sv on sv.id = v.service_id and sv.kind = ${kind}
     group by f.branch_id`);

  return branches.flatMap((place) => {
    const mine = weeks.filter((row) => row.branchId === place.id);
    const ahead = mine.filter((row) => row.monday > thisMonday);
    if (ahead.length === 0) return [];
    const recent = mine.filter((row) => row.monday < thisMonday);
    const lead = leads.find((row) => row.branch_id === place.id);
    const starter = starters.find((row) => row.branch_id === place.id);
    return [
      {
        branchId: place.id,
        name: place.name,
        people: Math.max(...ahead.map((row) => row.people)),
        weeks: ahead.map((row) => ({
          monday: row.monday,
          availableMin: row.availableMin,
          bookedMin: row.bookedMin,
        })),
        usualMin:
          recent.length === 0
            ? 0
            : Math.round(recent.reduce((sum, row) => sum + row.bookedMin, 0) / recent.length),
        leadsPerWeek: (lead?.leads ?? 0) / rules.recentWeeks,
        bookShare: lead && lead.leads > 0 ? lead.booked / lead.leads : 0,
        newClientMinPerWeek:
          starter && starter.clients > 0
            ? starter.minutes / starter.clients / rules.recentWeeks
            : 0,
      },
    ];
  });
}

/* ---- People ---- */

type FigureRules = Pick<CapacityRules, 'bookAgainDays' | 'noteHours' | 'noteKinds'>;

const EMPTY: Omit<PersonFigures, 'painDrop'> = {
  workedMin: 0,
  clients: 0,
  showUp: { part: 0, of: 0 },
  bookAgain: { part: 0, of: 0 },
  notesOnTime: { part: 0, of: 0 },
};

/**
 * The six figures for some people over a period, from visits that started in it. `branchId`
 * keeps it to their work at one branch. Pain scores are read only when `withPain` is true: the
 * caller has checked the reader may see health data.
 */
async function figuresOf(
  db: Db | Tx,
  staffIds: readonly string[],
  input: { since: Date; now: Date; branchId?: string; withPain: boolean; rules: FigureRules },
): Promise<Map<string, PersonFigures>> {
  const out = new Map<string, PersonFigures>();
  if (staffIds.length === 0) return out;
  const { rules } = input;
  const since = input.since.toISOString();
  const now = input.now.toISOString();
  const here = input.branchId ? sql`and a.branch_id = ${input.branchId}` : sql``;
  const noteKinds =
    rules.noteKinds.length === 0
      ? sql`false`
      : sql`v.kind::text in (${sql.join(
          rules.noteKinds.map((kind) => sql`${kind}`),
          sql`, `,
        )})`;
  const rows = await db.execute<{
    staff_id: string;
    worked_min: number;
    clients: number;
    came: number;
    missed: number;
    again_of: number;
    again: number;
    notes_due: number;
    notes_on_time: number;
  }>(sql`
    with visits as (
      select a.id, a.staff_id, a.client_id, a.starts_at, a.ends_at, a.status, sv.kind
        from appointment a
        join service sv on sv.id = a.service_id
       where a.staff_id in (${list(staffIds)}) ${here}
         and a.starts_at >= ${since}::timestamptz and a.starts_at < ${now}::timestamptz
         and a.status <> 'cancelled'
    ), base as (
      select staff_id,
             coalesce(round(sum(extract(epoch from ends_at - starts_at))
                              filter (where status = 'done') / 60), 0)::int as worked_min,
             count(distinct client_id) filter (where status = 'done')::int as clients,
             count(*) filter (where status in ('arrived', 'in_session', 'done'))::int as came,
             count(*) filter (where status = 'no_show')::int as missed
        from visits
       group by staff_id
    ), latest as (
      select distinct on (staff_id, client_id) staff_id, client_id, starts_at, ends_at
        from visits
       where status = 'done'
       order by staff_id, client_id, starts_at desc
    ), again as (
      select l.staff_id, count(*)::int as again_of,
             count(*) filter (where exists (
               select 1 from appointment n
                where n.client_id = l.client_id and n.status <> 'cancelled'
                  and n.starts_at > l.starts_at
                  and n.starts_at < l.ends_at + make_interval(days => ${rules.bookAgainDays}::int)
             ))::int as again
        from latest l
       group by l.staff_id
    ), notes as (
      select v.staff_id, count(*)::int as notes_due,
             count(*) filter (
               where n.created_at <= v.ends_at + make_interval(hours => ${rules.noteHours}::int)
             )::int as notes_on_time
        from visits v
        left join session_note n on n.appointment_id = v.id
       where v.status = 'done' and ${noteKinds}
         and v.ends_at <= ${now}::timestamptz - make_interval(hours => ${rules.noteHours}::int)
       group by v.staff_id
    )
    select b.staff_id, b.worked_min, b.clients, b.came, b.missed,
           coalesce(g.again_of, 0)::int as again_of, coalesce(g.again, 0)::int as again,
           coalesce(t.notes_due, 0)::int as notes_due,
           coalesce(t.notes_on_time, 0)::int as notes_on_time
      from base b
      left join again g on g.staff_id = b.staff_id
      left join notes t on t.staff_id = b.staff_id`);

  // Health data: asked for only when the reader may see it.
  const pain = input.withPain
    ? await db.execute<{ staff_id: string; clients: number; total: number }>(sql`
        with scores as (
          select n.staff_id, n.client_id,
                 first_value(n.pain) over w as first_pain,
                 last_value(n.pain) over w as last_pain,
                 count(*) over w as notes,
                 max(a.starts_at) over w as last_at
            from session_note n
            join appointment a on a.id = n.appointment_id
           where n.pain is not null and n.staff_id in (${list(staffIds)}) ${here}
             and a.starts_at < ${now}::timestamptz
          window w as (partition by n.staff_id, n.client_id order by a.starts_at
                       rows between unbounded preceding and unbounded following)
        )
        select staff_id, count(*)::int as clients, sum(first_pain - last_pain)::int as total
          from (select distinct staff_id, client_id, first_pain, last_pain, notes, last_at
                  from scores) c
         where notes >= 2 and last_at >= ${since}::timestamptz
         group by staff_id`)
    : [];

  for (const id of staffIds) {
    const row = rows.find((item) => item.staff_id === id);
    const scored = pain.find((item) => item.staff_id === id);
    out.set(id, {
      ...(row
        ? {
            workedMin: row.worked_min,
            clients: row.clients,
            showUp: { part: row.came, of: row.came + row.missed },
            bookAgain: { part: row.again, of: row.again_of },
            notesOnTime: { part: row.notes_on_time, of: row.notes_due },
          }
        : EMPTY),
      painDrop: input.withPain
        ? { total: scored?.total ?? 0, clients: scored?.clients ?? 0 }
        : null,
    });
  }
  return out;
}

const periodStart = (now: Date, days: number): Date => atIst(addDays(istDay(now), -days));

export interface TeamPerson {
  id: string;
  name: string;
  title: string;
  /** The kind of service they mostly give, for the colour of their badge. */
  kind: string | null;
  figures: PersonFigures;
}

/**
 * Every physio and coach of a branch with their figures for the last `days` days, in name order.
 * For the owner and that branch's manager.
 */
export async function teamFigures(
  db: Db | Tx,
  user: CurrentUser,
  branchId: string,
  days: number,
  now = new Date(),
  rules: FigureRules = CAPACITY_DEFAULTS,
): Promise<TeamPerson[]> {
  assertCan(user, 'team.view');
  if (!inBranch(user, branchId)) throw new AccessDeniedError('team.view');
  const staffRows = await db.execute<{
    id: string;
    full_name: string;
    title: string;
    kind: string | null;
  }>(sql`
    select s.id, s.full_name, s.title,
           (select sv.kind::text from staff_service ss
              join service sv on sv.id = ss.service_id
             where ss.staff_id = s.id
             order by sv.sort_order limit 1) as kind
      from staff s
      join staff_branch sb on sb.staff_id = s.id
     where sb.branch_id = ${branchId} and s.active and s.role in ('physio', 'coach')
     order by s.full_name, s.id`);
  const figures = await figuresOf(
    db,
    staffRows.map((row) => row.id),
    {
      since: periodStart(now, days),
      now,
      branchId,
      withPain: can(user.role, 'health.read'),
      rules,
    },
  );
  return staffRows.flatMap((row) => {
    const mine = figures.get(row.id);
    return mine
      ? [{ id: row.id, name: row.full_name, title: row.title, kind: row.kind, figures: mine }]
      : [];
  });
}

/**
 * One person's figures for the last `days` days, across every branch they work in. A physio or
 * coach may ask for their own and nobody else's; the owner for anyone's; a branch manager for
 * the people of their branch.
 */
export async function personFigures(
  db: Db | Tx,
  user: CurrentUser,
  staffId: string,
  days: number,
  now = new Date(),
  rules: FigureRules = CAPACITY_DEFAULTS,
): Promise<PersonFigures> {
  const own = user.staff.id === staffId && can(user.role, 'my_figures.view');
  if (!own) {
    assertCan(user, 'team.view');
    const places = await db.execute<{ branch_id: string }>(
      sql`select branch_id from staff_branch where staff_id = ${staffId}`,
    );
    if (!places.some((row) => inBranch(user, row.branch_id))) {
      throw new AccessDeniedError('team.view');
    }
  }
  const figures = await figuresOf(db, [staffId], {
    since: periodStart(now, days),
    now,
    withPain: can(user.role, 'health.read'),
    rules,
  });
  return figures.get(staffId) ?? { ...EMPTY, painDrop: null };
}

export interface BranchAverage {
  /** How many physios and coaches the average is taken over. */
  people: number;
  /** Null when there are too few people: an average of two would give the other one away. */
  figures: PersonFigures | null;
}

/**
 * The average of a branch's physios and coaches over the last `days` days: the same people, the
 * same visits and the same sums as the "Branch" line on the Team screen. No names and no
 * one person's figures come out of it. For the owner, that branch's manager, and a physio or
 * coach who works there (so "My figures" can show it beside their own).
 */
export async function branchAverage(
  db: Db | Tx,
  user: CurrentUser,
  branchId: string,
  days: number,
  now = new Date(),
  rules: FigureRules & Pick<CapacityRules, 'fewPeople'> = CAPACITY_DEFAULTS,
): Promise<BranchAverage> {
  const own = can(user.role, 'my_figures.view') && user.staff.branchIds.includes(branchId);
  if (!own) {
    assertCan(user, 'team.view');
    if (!inBranch(user, branchId)) throw new AccessDeniedError('team.view');
  }
  const staffRows = await db.execute<{ id: string }>(sql`
    select s.id
      from staff s
      join staff_branch sb on sb.staff_id = s.id
     where sb.branch_id = ${branchId} and s.active and s.role in ('physio', 'coach')`);
  if (staffRows.length < rules.fewPeople) return { people: staffRows.length, figures: null };
  const figures = await figuresOf(
    db,
    staffRows.map((row) => row.id),
    {
      since: periodStart(now, days),
      now,
      branchId,
      withPain: can(user.role, 'health.read'),
      rules,
    },
  );
  return { people: staffRows.length, figures: averageFigures([...figures.values()]) };
}
