import 'server-only';
import { sql, type SQL } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { addDays, dateLabel } from '@/lib/ist';
import { assertCan, inBranch, AccessDeniedError, type CurrentUser } from '@/modules/access';
import { getSettings } from '@/modules/settings';

/**
 * The Clients list and one client's page. Neither holds form answers, notes or pain scores:
 * those are read separately, only for people allowed to see health data.
 *
 * A client's state, in this order (the first that fits):
 * - **First visit**: they have never finished a visit.
 * - **Gone quiet**: sessions left in a live package, none booked, and no visit for the
 *   "gone quiet" setting.
 * - **Ends soon**: a live package with sessions left reaches its last day within the
 *   "ends soon" setting.
 * - **On track**: a live package or a visit booked.
 * - **No package**: none of the above.
 */

export const CLIENT_FILTERS = ['all', 'quiet', 'ending', 'new', 'owing'] as const;
export type ClientFilter = (typeof CLIENT_FILTERS)[number];
export type ClientState = 'new' | 'quiet' | 'ending' | 'ok' | 'none';

export const STATE_LABEL: Record<ClientState, string> = {
  new: 'First visit',
  quiet: 'Gone quiet',
  ending: 'Ends soon',
  ok: 'On track',
  none: 'No package',
};

export interface ClientRow {
  id: string;
  fullName: string;
  need: string | null;
  packageName: string | null;
  /** How many more live packages they hold besides the one named. */
  morePackages: number;
  left: number;
  total: number;
  expiresOn: string | null;
  nextVisit: { day: string; min: number } | null;
  lastVisit: string | null;
  state: ClientState;
  owesPaise: number;
}

export interface ClientList {
  rows: ClientRow[];
  counts: Record<ClientFilter, number>;
  /** How many clients are in each state, before the filter and the search. */
  states: Record<ClientState, number>;
  /** How many fit the filter and the search, before the page limit. */
  matching: number;
}

function clientState(branchId: string, today: string, endingDays: number, quietDays: number): SQL {
  const quietFrom = addDays(today, -quietDays);
  const endingBy = addDays(today, endingDays);
  return sql`
    with mine as (
      select c.id, c.full_name, c.need from client c where c.home_branch_id = ${branchId}
    ), line as (
      select cp.id, cp.client_id, cp.name, cp.starts_on, cp.expires_on,
             coalesce(sum(ce.delta) filter (where s.bookable), 0)::int as open,
             coalesce(sum(ce.delta) filter (where s.bookable and ce.kind in ('grant', 'adjust')), 0)::int as total
        from client_package cp
        join mine m on m.id = cp.client_id
        left join credit_entry ce on ce.client_package_id = cp.id
        left join service s on s.id = ce.service_id
       where cp.expires_on >= ${today}::date
       group by cp.id
    ), wallet as (
      select client_id, count(*)::int as packages, sum(open)::int as open, sum(total)::int as total,
             min(expires_on) filter (where open > 0) as ends,
             min(starts_on) as since,
             (array_agg(name order by expires_on))[1] as name
        from line group by client_id
    ), seen as (
      select m.id,
             (select max(a.starts_at) from appointment a
               where a.client_id = m.id and a.status = 'done') as last_visit,
             (select min(a.starts_at) from appointment a
               where a.client_id = m.id and a.status = 'booked' and a.starts_at >= now()) as next_visit,
             coalesce((select sum(f.amount_paise) from fee f
               where f.client_id = m.id and f.status = 'due'), 0)
             + coalesce((select sum(a.price_paise - coalesce((select sum(p.amount_paise) from payment p
                                                              where p.appointment_id = a.id), 0))
                 from appointment a
                where a.client_id = m.id and a.client_package_id is null and a.status = 'done'), 0)
               as owes
        from mine m
    ), listed as (
      select m.id, m.full_name, m.need, w.name as package_name, coalesce(w.packages, 0) as packages,
             coalesce(w.open, 0) as open, coalesce(w.total, 0) as total, w.ends,
             s.last_visit, s.next_visit, s.owes::bigint as owes,
             case
               when s.last_visit is null then 'new'
               when coalesce(w.open, 0) > 0 and s.next_visit is null
                    and s.last_visit < ${quietFrom}::date and w.since < ${quietFrom}::date then 'quiet'
               when w.ends is not null and w.ends <= ${endingBy}::date then 'ending'
               when w.packages > 0 or s.next_visit is not null then 'ok'
               else 'none'
             end as state
        from mine m
        join seen s on s.id = m.id
        left join wallet w on w.client_id = m.id
    )`;
}

const FILTER: Record<ClientFilter, SQL> = {
  all: sql`true`,
  quiet: sql`state = 'quiet'`,
  ending: sql`state = 'ending'`,
  new: sql`state = 'new' and next_visit is not null`,
  owing: sql`owes > 0`,
};

const ORDER: Record<ClientFilter, SQL> = {
  all: sql`next_visit nulls last, full_name`,
  quiet: sql`last_visit, full_name`,
  ending: sql`ends, full_name`,
  new: sql`next_visit, full_name`,
  owing: sql`owes desc, full_name`,
};

export async function clientList(
  db: Db | Tx,
  user: CurrentUser,
  input: { branchId: string; filter: ClientFilter; query?: string; today: string; limit?: number },
): Promise<ClientList> {
  assertCan(user, 'clients.view');
  if (!inBranch(user, input.branchId)) throw new AccessDeniedError('clients.view');
  const settings = await getSettings();
  const state = clientState(
    input.branchId,
    input.today,
    settings['packages.ending_soon_days'],
    settings['clients.quiet_days'],
  );
  const typed = (input.query ?? '').trim().replace(/[%_\\]/g, '');
  const search = typed.length >= 2 ? sql`full_name ilike ${`%${typed}%`}` : sql`true`;
  const [counts] = await db.execute<
    Record<ClientFilter | 'matching' | `s_${ClientState}`, number>
  >(sql`${state}
    select count(*)::int as "all",
           count(*) filter (where ${FILTER.quiet})::int as quiet,
           count(*) filter (where ${FILTER.ending})::int as ending,
           count(*) filter (where ${FILTER.new})::int as "new",
           count(*) filter (where ${FILTER.owing})::int as owing,
           count(*) filter (where ${FILTER[input.filter]} and ${search})::int as matching,
           count(*) filter (where state = 'new')::int as s_new,
           count(*) filter (where state = 'quiet')::int as s_quiet,
           count(*) filter (where state = 'ending')::int as s_ending,
           count(*) filter (where state = 'ok')::int as s_ok,
           count(*) filter (where state = 'none')::int as s_none
      from listed`);
  const rows = await db.execute<{
    id: string;
    full_name: string;
    need: string | null;
    package_name: string | null;
    packages: number;
    open: number;
    total: number;
    ends: string | null;
    last_day: string | null;
    next_day: string | null;
    next_min: number | null;
    state: ClientState;
    owes: string;
  }>(sql`${state}
    select id, full_name, need, package_name, packages, open, total, ends::text as ends, state, owes,
           (last_visit at time zone 'Asia/Kolkata')::date::text as last_day,
           (next_visit at time zone 'Asia/Kolkata')::date::text as next_day,
           (extract(hour from next_visit at time zone 'Asia/Kolkata') * 60
            + extract(minute from next_visit at time zone 'Asia/Kolkata'))::int as next_min
      from listed
     where ${FILTER[input.filter]} and ${search}
     order by ${ORDER[input.filter]}
     limit ${input.limit ?? 60}`);
  return {
    counts: {
      all: counts?.all ?? 0,
      quiet: counts?.quiet ?? 0,
      ending: counts?.ending ?? 0,
      new: counts?.new ?? 0,
      owing: counts?.owing ?? 0,
    },
    states: {
      new: counts?.s_new ?? 0,
      quiet: counts?.s_quiet ?? 0,
      ending: counts?.s_ending ?? 0,
      ok: counts?.s_ok ?? 0,
      none: counts?.s_none ?? 0,
    },
    matching: counts?.matching ?? 0,
    rows: [...rows].map((row) => ({
      id: row.id,
      fullName: row.full_name,
      need: row.need,
      packageName: row.package_name,
      morePackages: Math.max(0, row.packages - 1),
      left: row.open,
      total: row.total,
      expiresOn: row.ends,
      nextVisit:
        row.next_day && row.next_min !== null ? { day: row.next_day, min: row.next_min } : null,
      lastVisit: row.last_day,
      state: row.state,
      owesPaise: Number(row.owes),
    })),
  };
}

export interface ClientVisit {
  id: string;
  day: string;
  startMin: number;
  serviceName: string;
  kind: string;
  staffName: string;
  branchName: string;
  status: string;
  firstVisit: boolean;
  source: string;
  /** Not from a package, finished, and not fully paid. */
  owesPaise: number;
}

export interface LedgerLine {
  id: number;
  at: string;
  kind: 'grant' | 'hold' | 'release' | 'use' | 'adjust';
  delta: number;
  serviceName: string;
  serviceKind: string;
  packageName: string;
  /** The day of the visit the line is about, when there is one. */
  visitDay: string | null;
  reason: string | null;
  by: string | null;
}

export interface ClientFee {
  id: string;
  kind: 'late_cancel' | 'no_show';
  amountPaise: number;
  status: 'due' | 'paid' | 'waived';
  visitDay: string;
  serviceName: string;
  waiveReason: string | null;
  waivedBy: string | null;
}

export interface ClientPayment {
  id: string;
  day: string;
  amountPaise: number;
  method: string;
  simulated: boolean;
  /** "Package: 10 physiotherapy sessions", "Visit on Thu 3 Dec", "Late cancellation fee". */
  what: string;
  takenBy: string | null;
}

export interface OldPackage {
  id: string;
  name: string;
  pricePaise: number;
  soldOn: string;
  expiresOn: string;
}

export interface ClientPage {
  id: string;
  fullName: string;
  phone: string | null;
  need: string | null;
  source: string;
  adName: string | null;
  leadId: string | null;
  homeBranchId: string;
  homeBranchName: string;
  since: string;
  upcoming: ClientVisit[];
  past: ClientVisit[];
  pastCount: number;
  ledger: LedgerLine[];
  fees: ClientFee[];
  payments: ClientPayment[];
  oldPackages: OldPackage[];
  owesPaise: number;
  paidPaise: number;
}

/**
 * Everything the desk needs about one client. Open to the owner, and to a manager or front desk
 * of the client's own branch or of any branch the client has visited.
 */
export async function clientPage(
  db: Db | Tx,
  user: CurrentUser,
  id: string,
): Promise<ClientPage | null> {
  assertCan(user, 'clients.view');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const [person] = await db.execute<{
    id: string;
    full_name: string;
    phone: string | null;
    need: string | null;
    source: string;
    home_branch_id: string;
    branch_name: string;
    since: string;
    ad_name: string | null;
    lead_id: string | null;
    visited: string[] | null;
  }>(sql`
    select c.id, c.full_name, c.phone, c.need, c.source::text as source, c.home_branch_id,
           b.name as branch_name, (c.created_at at time zone 'Asia/Kolkata')::date::text as since,
           (select a.name from lead l join ad a on a.id = l.ad_id
             where l.client_id = c.id order by l.first_message_at limit 1) as ad_name,
           (select l.id from lead l where l.client_id = c.id
             order by l.first_message_at desc limit 1) as lead_id,
           (select array_agg(distinct a.branch_id::text) from appointment a
             where a.client_id = c.id) as visited
      from client c join branch b on b.id = c.home_branch_id
     where c.id = ${id}`);
  if (!person) return null;
  const places = [person.home_branch_id, ...(person.visited ?? [])];
  if (!places.some((branchId) => inBranch(user, branchId)))
    throw new AccessDeniedError('clients.view');

  const visits = await db.execute<{
    id: string;
    day: string;
    start_min: number;
    service_name: string;
    kind: string;
    staff_name: string;
    branch_name: string;
    status: string;
    first_visit: boolean;
    source: string;
    upcoming: boolean;
    owes: number;
  }>(sql`
    select a.id, (a.starts_at at time zone 'Asia/Kolkata')::date::text as day,
           (extract(hour from a.starts_at at time zone 'Asia/Kolkata') * 60
            + extract(minute from a.starts_at at time zone 'Asia/Kolkata'))::int as start_min,
           s.name as service_name, s.kind::text as kind, st.full_name as staff_name,
           b.name as branch_name, a.status::text as status, a.first_visit, a.source::text as source,
           (a.status in ('booked', 'arrived', 'in_session') and a.ends_at >= now() - interval '3 hours')
             as upcoming,
           case when a.client_package_id is null and a.status = 'done'
                then greatest(0, a.price_paise - coalesce((select sum(p.amount_paise) from payment p
                                                          where p.appointment_id = a.id), 0))
                else 0 end::int as owes
      from appointment a
      join service s on s.id = a.service_id
      join staff st on st.id = a.staff_id
      join branch b on b.id = a.branch_id
     where a.client_id = ${id}
     order by a.starts_at desc
     limit 400`);
  const toVisit = (row: (typeof visits)[number]): ClientVisit => ({
    id: row.id,
    day: row.day,
    startMin: row.start_min,
    serviceName: row.service_name,
    kind: row.kind,
    staffName: row.staff_name,
    branchName: row.branch_name,
    status: row.status,
    firstVisit: row.first_visit,
    source: row.source,
    owesPaise: row.owes,
  });
  const all = [...visits];
  const upcoming = all
    .filter((row) => row.upcoming)
    .map(toVisit)
    .reverse();
  const past = all.filter((row) => !row.upcoming).map(toVisit);

  const ledger = await db.execute<{
    /** A big whole number, which the database hands over as text. */
    id: string;
    at: string;
    kind: LedgerLine['kind'];
    delta: number;
    service_name: string;
    service_kind: string;
    package_name: string;
    visit_day: string | null;
    reason: string | null;
    by: string | null;
  }>(sql`
    select ce.id, (ce.created_at at time zone 'Asia/Kolkata')::date::text as at, ce.kind::text as kind,
           ce.delta, s.name as service_name, s.kind::text as service_kind, cp.name as package_name,
           (a.starts_at at time zone 'Asia/Kolkata')::date::text as visit_day, ce.reason,
           st.full_name as by
      from credit_entry ce
      join client_package cp on cp.id = ce.client_package_id
      join service s on s.id = ce.service_id
      left join appointment a on a.id = ce.appointment_id
      left join staff st on st.id = ce.actor_staff_id
     where cp.client_id = ${id}
     order by ce.created_at desc, ce.id desc
     limit 80`);

  const fees = await db.execute<{
    id: string;
    kind: ClientFee['kind'];
    amount_paise: number;
    status: ClientFee['status'];
    visit_day: string;
    service_name: string;
    waive_reason: string | null;
    waived_by: string | null;
  }>(sql`
    select f.id, f.kind::text as kind, f.amount_paise, f.status::text as status,
           (a.starts_at at time zone 'Asia/Kolkata')::date::text as visit_day,
           s.name as service_name, f.waive_reason, st.full_name as waived_by
      from fee f
      join appointment a on a.id = f.appointment_id
      join service s on s.id = a.service_id
      left join staff st on st.id = f.waived_by
     where f.client_id = ${id}
     order by (f.status = 'due') desc, f.created_at desc
     limit 40`);

  const payments = await db.execute<{
    id: string;
    day: string;
    amount_paise: number;
    method: string;
    simulated: boolean;
    package_name: string | null;
    visit_day: string | null;
    fee_kind: string | null;
    taken_by: string | null;
  }>(sql`
    select p.id, (p.received_at at time zone 'Asia/Kolkata')::date::text as day, p.amount_paise,
           p.method::text as method, p.simulated, cp.name as package_name,
           (a.starts_at at time zone 'Asia/Kolkata')::date::text as visit_day,
           f.kind::text as fee_kind, st.full_name as taken_by
      from payment p
      left join client_package cp on cp.id = p.client_package_id
      left join appointment a on a.id = p.appointment_id
      left join fee f on f.id = p.fee_id
      left join staff st on st.id = p.received_by
     where p.client_id = ${id}
     order by p.received_at desc
     limit 40`);

  const [money] = await db.execute<{ paid: string }>(
    sql`select coalesce(sum(amount_paise), 0) as paid from payment where client_id = ${id}`,
  );

  const old = await db.execute<{
    id: string;
    name: string;
    price_paise: number;
    sold_on: string;
    expires_on: string;
  }>(sql`
    select id, name, price_paise, (sold_at at time zone 'Asia/Kolkata')::date::text as sold_on,
           expires_on::text as expires_on
      from client_package
     where client_id = ${id} and expires_on < (now() at time zone 'Asia/Kolkata')::date
     order by expires_on desc limit 20`);

  const feeList = [...fees].map((row) => ({
    id: row.id,
    kind: row.kind,
    amountPaise: row.amount_paise,
    status: row.status,
    visitDay: row.visit_day,
    serviceName: row.service_name,
    waiveReason: row.waive_reason,
    waivedBy: row.waived_by,
  }));
  return {
    id: person.id,
    fullName: person.full_name,
    phone: person.phone,
    need: person.need,
    source: person.source,
    adName: person.ad_name,
    leadId: person.lead_id,
    homeBranchId: person.home_branch_id,
    homeBranchName: person.branch_name,
    since: person.since,
    upcoming,
    past: past.slice(0, 12),
    pastCount: past.length,
    ledger: [...ledger].map((row) => ({
      id: Number(row.id),
      at: row.at,
      kind: row.kind,
      delta: row.delta,
      serviceName: row.service_name,
      serviceKind: row.service_kind,
      packageName: row.package_name,
      visitDay: row.visit_day,
      reason: row.reason,
      by: row.by,
    })),
    fees: feeList,
    payments: [...payments].map((row) => ({
      id: row.id,
      day: row.day,
      amountPaise: row.amount_paise,
      method: row.method,
      simulated: row.simulated,
      what: row.package_name
        ? `Package: ${row.package_name}`
        : row.fee_kind
          ? row.fee_kind === 'no_show'
            ? 'No-show fee'
            : 'Late cancellation fee'
          : row.visit_day
            ? `Visit on ${dateLabel(row.visit_day)}`
            : 'Visit',
      takenBy: row.taken_by,
    })),
    oldPackages: [...old].map((row) => ({
      id: row.id,
      name: row.name,
      pricePaise: row.price_paise,
      soldOn: row.sold_on,
      expiresOn: row.expires_on,
    })),
    owesPaise:
      feeList
        .filter((item) => item.status === 'due')
        .reduce((sum, item) => sum + item.amountPaise, 0) +
      past.reduce((sum, visit) => sum + visit.owesPaise, 0),
    paidPaise: Number(money?.paid ?? 0),
  };
}
