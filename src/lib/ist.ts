/**
 * India time. The app stores UTC and shows every date and time in India, which is always
 * 5 hours 30 minutes ahead and has no summer time. A "day" is a string like "2026-12-18".
 */
export const IST = 'Asia/Kolkata';
const OFFSET_MS = 330 * 60_000;
const DAY_MS = 86_400_000;

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

/** The same instant, shifted so its UTC fields read as India's clock. */
function shifted(at: Date): Date {
  return new Date(at.getTime() + OFFSET_MS);
}

/** The day in India, for example "2026-12-18". */
export function istDay(at: Date): string {
  return shifted(at).toISOString().slice(0, 10);
}

/** Minutes since midnight in India, 0 to 1439. */
export function istMinutes(at: Date): number {
  const s = shifted(at);
  return s.getUTCHours() * 60 + s.getUTCMinutes();
}

/** The hour of the day in India, 0 to 23. */
export function istHour(at: Date): number {
  return shifted(at).getUTCHours();
}

/** The instant of a clock time on a day in India. */
export function atIst(day: string, minutes = 0): Date {
  return new Date(Date.parse(`${day}T00:00:00Z`) - OFFSET_MS + minutes * 60_000);
}

export function isDay(value: unknown): value is string {
  return (
    typeof value === 'string' &&
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    !Number.isNaN(Date.parse(`${value}T00:00:00Z`))
  );
}

export function addDays(day: string, count: number): string {
  return new Date(Date.parse(`${day}T00:00:00Z`) + count * DAY_MS).toISOString().slice(0, 10);
}

/** Whole days from one day to another; negative when `to` is earlier. */
export function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS);
}

/** 0 is Sunday. */
export function weekdayOf(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** The Monday of the week a day falls in. */
export function mondayOf(day: string): string {
  return addDays(day, -((weekdayOf(day) + 6) % 7));
}

/** The first day of the month a day falls in. */
export function monthStart(day: string): string {
  return `${day.slice(0, 7)}-01`;
}

/** The start and end instants of a day in India. */
export function dayRange(day: string): [Date, Date] {
  return [atIst(day), atIst(addDays(day, 1))];
}

/** For example "10:30 am". */
export function clock(at: Date): string {
  return clockOf(istMinutes(at));
}

export function clockOf(minutes: number): string {
  const hour = Math.floor(minutes / 60);
  const minute = minutes % 60;
  return `${((hour + 11) % 12) + 1}:${String(minute).padStart(2, '0')} ${hour < 12 ? 'am' : 'pm'}`;
}

/** For example "Friday 18 December". */
export function longDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return `${WEEKDAYS[date.getUTCDay()] ?? ''} ${date.getUTCDate()} ${MONTHS[date.getUTCMonth()] ?? ''}`;
}

/** For example "Fri 18 Dec". */
export function shortDay(day: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  return `${(WEEKDAYS[date.getUTCDay()] ?? '').slice(0, 3)} ${date.getUTCDate()} ${(MONTHS[date.getUTCMonth()] ?? '').slice(0, 3)}`;
}

/** For example "18 Dec", or "18 Dec 2027" when the year differs from `today`'s. */
export function dateLabel(day: string, today?: string): string {
  const date = new Date(`${day}T00:00:00Z`);
  const base = `${date.getUTCDate()} ${(MONTHS[date.getUTCMonth()] ?? '').slice(0, 3)}`;
  return today && today.slice(0, 4) !== day.slice(0, 4) ? `${base} ${day.slice(0, 4)}` : base;
}

/** "Today", "Tomorrow", "Yesterday" or the short day. */
export function relativeDay(day: string, today: string): string {
  const gap = daysBetween(today, day);
  if (gap === 0) return 'Today';
  if (gap === 1) return 'Tomorrow';
  if (gap === -1) return 'Yesterday';
  return shortDay(day);
}

export function istLongDate(at: Date): string {
  return longDay(istDay(at));
}

export function greeting(at: Date): string {
  const hour = istHour(at);
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
