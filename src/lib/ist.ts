/** India time. The app stores UTC and shows every date and time in Asia/Kolkata. */
export const IST = 'Asia/Kolkata';

/** The hour of the day in India, 0 to 23. */
export function istHour(at: Date): number {
  const hour = new Intl.DateTimeFormat('en-GB', {
    timeZone: IST,
    hour: '2-digit',
    hourCycle: 'h23',
  }).format(at);
  return Number(hour);
}

/** For example "Friday 18 December". */
export function istLongDate(at: Date): string {
  const parts = new Intl.DateTimeFormat('en-IN', {
    timeZone: IST,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).formatToParts(at);
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('weekday')} ${part('day')} ${part('month')}`;
}

export function greeting(at: Date): string {
  const hour = istHour(at);
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}
