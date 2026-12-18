import { addDays, atIst, clockOf, istDay, istMinutes, shortDay, weekdayOf } from '@/lib/ist';

/**
 * Weekly hours and time off, as plain arithmetic. Hours are minutes since midnight in India;
 * weekday 0 is Sunday. Nothing here touches the database, so screens and tests can use it too.
 */

/** One stretch of work: a branch, a weekday and the minutes it runs between. */
export interface Stretch {
  branchId: string;
  weekday: number;
  startMin: number;
  endMin: number;
}

export const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
] as const;

/** The week as STAIRS reads it: Monday first, Sunday last. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

/** "09:30" for 570: what a time box holds. */
export function minToTime(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  return `${String(hour).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;
}

/** 570 for "09:30", or null when it is not a time. "24:00" is the end of the day. */
export function timeToMin(time: string): number | null {
  const found = /^(\d{1,2}):(\d{2})$/.exec(time.trim());
  if (!found) return null;
  const minutes = Number(found[1]) * 60 + Number(found[2]);
  return Number(found[2]) < 60 && minutes <= 1440 ? minutes : null;
}

const sameDay = (a: Stretch, b: Stretch) => a.weekday === b.weekday;

/**
 * What is wrong with a week of hours, in a sentence, or null when it is fine. The database has
 * the same rules; these words are kinder than its refusal.
 */
export function hoursProblem(week: readonly Stretch[]): string | null {
  for (const stretch of week) {
    const day = WEEKDAY_NAMES[stretch.weekday];
    if (!day) return 'One of the days is not a day of the week.';
    const whole = Number.isInteger(stretch.startMin) && Number.isInteger(stretch.endMin);
    if (!whole || stretch.startMin < 0 || stretch.endMin > 1440) {
      return `${day}: fill in both the start and the finish.`;
    }
    if (stretch.endMin <= stretch.startMin) {
      return `${day}: the finish must be later than the start.`;
    }
    if (stretch.endMin - stretch.startMin < 15) {
      return `${day}: a stretch of work must be at least 15 minutes.`;
    }
    const clash = week.find(
      (other) =>
        other !== stretch &&
        sameDay(other, stretch) &&
        other.startMin < stretch.endMin &&
        other.endMin > stretch.startMin,
    );
    if (clash)
      return `${day}: two stretches of work overlap. A person can be in one place at a time.`;
  }
  return null;
}

/** A booked visit, placed on the weekly grid. */
export interface PlacedVisit {
  branchId: string;
  startsAt: Date;
  endsAt: Date;
}

function fits(week: readonly Stretch[], visit: PlacedVisit): boolean {
  const weekday = weekdayOf(istDay(visit.startsAt));
  const startMin = istMinutes(visit.startsAt);
  const endMin =
    startMin + Math.round((visit.endsAt.getTime() - visit.startsAt.getTime()) / 60_000);
  return week.some(
    (stretch) =>
      stretch.branchId === visit.branchId &&
      stretch.weekday === weekday &&
      stretch.startMin <= startMin &&
      stretch.endMin >= endMin,
  );
}

/**
 * The booked visits a change of hours would leave outside working hours: inside the old hours,
 * outside the new ones. A visit that was already outside is not this change's doing.
 */
export function strandedVisits<V extends PlacedVisit>(
  before: readonly Stretch[],
  after: readonly Stretch[],
  visits: readonly V[],
): V[] {
  return visits.filter((visit) => fits(before, visit) && !fits(after, visit));
}

/**
 * The sentence shown when booked visits stand in the way of a change. Nothing is ever cancelled
 * for the person: they are told how many, when the first few are, and where to deal with them.
 */
export function inTheWayWords(starts: readonly Date[]): string {
  const sorted = [...starts].sort((a, b) => a.getTime() - b.getTime());
  const named = sorted
    .slice(0, 3)
    .map((at) => `${shortDay(istDay(at))} at ${clockOf(istMinutes(at))}`);
  const more = sorted.length - named.length;
  const list = more > 0 ? `${named.join(', ')} and ${String(more)} more` : named.join(', ');
  const count =
    sorted.length === 1
      ? '1 booked visit is in the way'
      : `${String(sorted.length)} booked visits are in the way`;
  return `${count}: ${list}. Move or cancel ${sorted.length === 1 ? 'it' : 'them'} in the Calendar first. Nothing has been changed.`;
}

export interface WeekLine {
  /** "Mon to Sat", "Mon, Wed, Fri" or "Sun". */
  days: string;
  /** "8:00 am to 2:00 pm", with the branch when the person works in more than one. */
  hours: string;
}

/**
 * A week of hours in as few lines as it takes: days with the same hours are written together.
 * `branchName` is given when the person works in more than one branch.
 */
export function weekLines(
  week: readonly Stretch[],
  branchName?: (branchId: string) => string,
): WeekLine[] {
  const perDay = WEEK_ORDER.map((weekday) => ({
    weekday,
    hours: week
      .filter((stretch) => stretch.weekday === weekday)
      .sort((a, b) => a.startMin - b.startMin)
      .map(
        (stretch) =>
          `${clockOf(stretch.startMin)} to ${clockOf(stretch.endMin)}${branchName ? ` at ${branchName(stretch.branchId)}` : ''}`,
      )
      .join(', and '),
  })).filter((day) => day.hours !== '');
  const lines: { weekdays: number[]; hours: string }[] = [];
  for (const day of perDay) {
    const same = lines.find((line) => line.hours === day.hours);
    if (same) same.weekdays.push(day.weekday);
    else lines.push({ weekdays: [day.weekday], hours: day.hours });
  }
  const short = (weekday: number) => (WEEKDAY_NAMES[weekday] ?? '').slice(0, 3);
  const place = (weekday: number) => WEEK_ORDER.indexOf(weekday as (typeof WEEK_ORDER)[number]);
  return lines.map((line) => {
    const first = line.weekdays[0] ?? 0;
    const last = line.weekdays.at(-1) ?? 0;
    const run = place(last) - place(first) === line.weekdays.length - 1;
    const days =
      line.weekdays.length >= 3 && run
        ? `${short(first)} to ${short(last)}`
        : line.weekdays.map(short).join(', ');
    return { days, hours: line.hours };
  });
}

export interface LeaveAsk {
  firstDay: string;
  lastDay: string;
  /** Left out for whole days. Otherwise the time off starts and ends at these minutes. */
  fromMin?: number;
  toMin?: number;
}

/** The instants a request for time off covers. Whole days run to the end of the last day. */
export function leaveSpan(ask: LeaveAsk): { startsAt: Date; endsAt: Date } {
  return {
    startsAt: atIst(ask.firstDay, ask.fromMin ?? 0),
    endsAt:
      ask.toMin === undefined ? atIst(addDays(ask.lastDay, 1)) : atIst(ask.lastDay, ask.toMin),
  };
}

/** "Mon 21 Dec", "Mon 21 Dec to Wed 23 Dec" or "Mon 21 Dec, 2:00 pm to 5:00 pm". */
export function leaveWords(startsAt: Date, endsAt: Date): string {
  const firstDay = istDay(startsAt);
  const wholeDays = istMinutes(startsAt) === 0 && istMinutes(endsAt) === 0;
  if (wholeDays) {
    const lastDay = addDays(istDay(endsAt), -1);
    return lastDay <= firstDay
      ? shortDay(firstDay)
      : `${shortDay(firstDay)} to ${shortDay(lastDay)}`;
  }
  const lastDay = istDay(endsAt);
  const from = `${shortDay(firstDay)}, ${clockOf(istMinutes(startsAt))}`;
  return lastDay === firstDay
    ? `${from} to ${clockOf(istMinutes(endsAt))}`
    : `${from} to ${shortDay(lastDay)}, ${clockOf(istMinutes(endsAt))}`;
}
