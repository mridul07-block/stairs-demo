import { addDays, dateLabel, daysBetween, monthStart } from '@/lib/ist';

/**
 * The sums and the words behind the owner's Home. Nothing here touches the database: the counts
 * come in, and running totals, shares, the hour grid and the "money at risk" lines come out.
 * Money is whole paise throughout.
 */

// ---- Today ----

export interface TodayVisits {
  /** Finished. */
  done: number;
  /** Arrived or in a session now. */
  here: number;
  /** Booked, and the time has not come yet. */
  toCome: number;
  /** Booked, the time has passed and nobody has checked them in. */
  late: number;
  /** Did not come. */
  missed: number;
  /** Cancelled. These are not counted as today's visits. */
  cancelled: number;
}

/** Today's visits: every one that was not cancelled. */
export function visitsPlanned(visits: TodayVisits): number {
  return visits.done + visits.here + visits.toCome + visits.late + visits.missed;
}

// ---- Money, day by day ----

/** What came in on one day in India. Days with nothing may be left out. */
export interface DayMoney {
  day: string;
  paise: number;
}

export interface MoneyDay extends DayMoney {
  /** Everything from the first day up to the end of this one. */
  sum: number;
}

/** Every day from `from` to `to`, both counted, with the running total. Empty days count 0. */
export function runningTotal(rows: readonly DayMoney[], from: string, to: string): MoneyDay[] {
  const byDay = new Map<string, number>();
  for (const row of rows) byDay.set(row.day, (byDay.get(row.day) ?? 0) + row.paise);
  const out: MoneyDay[] = [];
  let sum = 0;
  for (let i = 0; i <= daysBetween(from, to); i += 1) {
    const day = addDays(from, i);
    const paise = byDay.get(day) ?? 0;
    sum += paise;
    out.push({ day, paise, sum });
  }
  return out;
}

/** The first day of the month before the one `day` falls in. */
export function lastMonthStart(day: string): string {
  return monthStart(addDays(monthStart(day), -1));
}

export interface MonthMoney {
  /** This month, from the 1st to today. */
  now: MoneyDay[];
  /** All of last month. */
  before: MoneyDay[];
  /** Received this month so far. */
  nowPaise: number;
  /**
   * Received last month by the same day of the month. When last month was shorter than today's
   * date (the 30th against February), it is all of last month.
   */
  sameDaysPaise: number;
  /** This month against the same days last month, in per cent. Null when last month had nothing. */
  changePct: number | null;
}

/** This month against last month, from what came in each day. `rows` must cover both months. */
export function monthMoney(rows: readonly DayMoney[], today: string): MonthMoney {
  const first = monthStart(today);
  const now = runningTotal(rows, first, today);
  const before = runningTotal(rows, lastMonthStart(today), addDays(first, -1));
  const nowPaise = now.at(-1)?.sum ?? 0;
  const sameDaysPaise = before[Math.min(now.length, before.length) - 1]?.sum ?? 0;
  return {
    now,
    before,
    nowPaise,
    sameDaysPaise,
    changePct: sameDaysPaise > 0 ? Math.round((nowPaise / sameDaysPaise - 1) * 100) + 0 : null,
  };
}

/** "12% more than the same days last month". */
export function changeWords(changePct: number | null): string {
  if (changePct === null) return 'Nothing came in on the same days last month';
  if (changePct === 0) return 'The same as the same days last month';
  return `${Math.abs(changePct)}% ${changePct > 0 ? 'more' : 'less'} than the same days last month`;
}

// ---- Where the money comes from ----

export interface MoneyPart {
  /** A kind of service, "fees", or "other". */
  key: string;
  name: string;
  paise: number;
}

/**
 * Amounts that may carry a fraction of a paisa, as whole paise that add up to exactly `total`.
 * Each is rounded down, and the paise left over go one each to the amounts that lost the most.
 */
export function shareOut(amounts: readonly number[], total: number): number[] {
  const floors = amounts.map((amount) => Math.max(0, Math.floor(amount)));
  let left = Math.round(total) - floors.reduce((sum, amount) => sum + amount, 0);
  const byLoss = amounts
    .map((amount, index) => ({ index, loss: amount - Math.floor(amount) }))
    .sort((a, b) => b.loss - a.loss || a.index - b.index);
  for (let i = 0; left > 0 && byLoss.length > 0; i += 1, left -= 1) {
    const index = byLoss[i % byLoss.length]?.index ?? 0;
    floors[index] = (floors[index] ?? 0) + 1;
  }
  return floors;
}

export const OTHER_KEY = 'other';

/**
 * Parts for a pie, biggest first. A pie reads well with up to five parts, so with more the four
 * biggest are kept and the rest are added up as "Other". Money that belongs to no part at all
 * (its key is "other") always goes there. Parts with nothing are left out.
 */
export function foldParts(parts: readonly MoneyPart[], max = 5): MoneyPart[] {
  const named = parts
    .filter((part) => part.paise > 0 && part.key !== OTHER_KEY)
    .sort((a, b) => b.paise - a.paise || a.name.localeCompare(b.name));
  const loose = parts
    .filter((part) => part.key === OTHER_KEY)
    .reduce((sum, part) => sum + Math.max(0, part.paise), 0);
  if (loose === 0 && named.length <= max) return named;
  const kept = named.slice(0, max - 1);
  const rest = named.slice(max - 1).reduce((sum, part) => sum + part.paise, loose);
  return rest > 0 ? [...kept, { key: OTHER_KEY, name: 'Other', paise: rest }] : kept;
}

// ---- Which hours are full ----

/** One hour of one weekday, added up over several weeks. */
export interface HourCell {
  /** 1 is Monday, 6 is Saturday. */
  weekday: number;
  /** The hour it starts, 0 to 23, in India. */
  hour: number;
  bookedMin: number;
  availableMin: number;
}

export const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

export interface HeatSpot {
  weekday: number;
  hour: number;
  pct: number;
}

export interface HeatGrid {
  /** The hours along the top, from the first hour anyone is rostered to the last. */
  hours: number[];
  /**
   * `values[weekday - 1][hour - hours[0]]`: how full, 0 to 100. An hour nobody is rostered for is
   * left out, so the chart shows a gap there and not a false "0% full".
   */
  values: number[][];
  fullest: HeatSpot | null;
  quietest: HeatSpot | null;
}

/** The hour grid for the chart: booked out of available for each weekday and hour. */
export function heatGrid(cells: readonly HourCell[]): HeatGrid {
  const open = cells.filter(
    (cell) => cell.availableMin > 0 && cell.weekday >= 1 && cell.weekday <= WEEKDAYS.length,
  );
  if (open.length === 0) return { hours: [], values: [], fullest: null, quietest: null };
  const first = Math.min(...open.map((cell) => cell.hour));
  const last = Math.max(...open.map((cell) => cell.hour));
  const hours = Array.from({ length: last - first + 1 }, (_, index) => first + index);
  const values: number[][] = WEEKDAYS.map(() => []);
  let fullest: HeatSpot | null = null;
  let quietest: HeatSpot | null = null;
  const sorted = [...open].sort((a, b) => a.weekday - b.weekday || a.hour - b.hour);
  for (const cell of sorted) {
    const pct = Math.min(100, Math.max(0, Math.round((cell.bookedMin / cell.availableMin) * 100)));
    const row = values[cell.weekday - 1];
    if (row) row[cell.hour - first] = pct;
    const spot = { weekday: cell.weekday, hour: cell.hour, pct };
    if (!fullest || pct > fullest.pct) fullest = spot;
    if (!quietest || pct < quietest.pct) quietest = spot;
  }
  return { hours, values, fullest, quietest };
}

// ---- Money at risk ----

export type RiskKey = 'ending' | 'quiet' | 'fees' | 'leads';

export interface RiskInput {
  today: string;
  /** Live packages whose last day is within `days`, and what they cost when bought. */
  ending: { count: number; paise: number; days: number };
  /** Packages with sessions left and a client who has not come for `days`, and what is left. */
  quiet: { count: number; paise: number; days: number };
  /** Late-cancellation and no-show fees not yet paid or waived. */
  fees: { count: number; paise: number; oldestDay: string | null };
  /** Chats nobody has answered. `waited` is how long the oldest has waited, in words. */
  leads: { count: number; waited: string | null };
}

export interface RiskRow {
  key: RiskKey;
  /** The count, in a few words. */
  title: string;
  /** One line: what it is and what the amount means. */
  why: string;
  /** Null where no honest amount exists. */
  amountPaise: number | null;
  /** The one thing to do about it. Null when there is nothing to do. */
  action: { label: string; href: string } | null;
}

const some = (count: number, one: string, many: string): string =>
  `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`;

/** The four "money at risk" lines, always in the same order. */
export function riskRows(input: RiskInput): RiskRow[] {
  const { ending, quiet, fees, leads } = input;
  return [
    {
      key: 'ending',
      title:
        ending.count === 0
          ? `No package ends in the next ${ending.days} days`
          : `${some(ending.count, 'package ends', 'packages end')} in the next ${ending.days} days`,
      why:
        ending.count === 0
          ? 'Nothing to renew just now.'
          : 'The amount is what these clients paid for them: what renewing would bring in again.',
      amountPaise: ending.count === 0 ? null : ending.paise,
      action: ending.count === 0 ? null : { label: 'See the list', href: '/packages?show=ending' },
    },
    {
      key: 'quiet',
      title:
        quiet.count === 0
          ? 'Nobody with sessions left has gone quiet'
          : `${some(quiet.count, 'package', 'packages')} gone quiet`,
      why:
        quiet.count === 0
          ? `Everyone with sessions left has come in the last ${quiet.days} days or has a visit booked.`
          : `The client has sessions left, nothing booked and no visit for ${quiet.days} days. The amount is the sessions paid for and not used.`,
      amountPaise: quiet.count === 0 ? null : quiet.paise,
      action: quiet.count === 0 ? null : { label: 'See the list', href: '/packages?show=quiet' },
    },
    {
      key: 'fees',
      title:
        fees.count === 0
          ? 'No fees to collect'
          : `${some(fees.count, 'fee', 'fees')} not collected`,
      why:
        fees.count === 0
          ? 'Every late-cancellation and no-show fee is paid or waived.'
          : `For late cancellations and no-shows, not yet paid or waived.${
              fees.oldestDay ? ` The oldest is from ${dateLabel(fees.oldestDay, input.today)}.` : ''
            }`,
      amountPaise: fees.count === 0 ? null : fees.paise,
      action: fees.count === 0 ? null : { label: 'See who owes', href: '/clients?show=owing' },
    },
    {
      key: 'leads',
      title:
        leads.count === 0
          ? 'Every lead has an answer'
          : `${some(leads.count, 'lead is', 'leads are')} waiting for a reply`,
      why:
        leads.count === 0
          ? 'Nobody is waiting for a reply.'
          : `${leads.waited ? `The longest wait is ${leads.waited}. ` : ''}No amount: nobody can know yet what a lead will buy.`,
      amountPaise: null,
      action: leads.count === 0 ? null : { label: 'Answer them', href: '/leads' },
    },
  ];
}
