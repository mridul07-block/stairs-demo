import Link from 'next/link';
import { addDays, shortDay } from '@/lib/ist';
import { hrefWith, type SearchParams } from '@/lib/params';
import { Icon } from '@/ui/icon';
import { DayPicker } from './day-picker';

/** Move a day back or forward, jump to today, or pick any day. */
export function DayNav({
  path,
  params,
  day,
  today,
}: {
  path: string;
  params: SearchParams;
  day: string;
  today: string;
}) {
  const to = (target: string) =>
    hrefWith(path, params, {
      day: target === today ? null : target,
      visit: null,
      book: null,
      move: null,
      at: null,
      ask: null,
    });
  return (
    <div className="day-nav">
      <Link
        className="round"
        href={to(addDays(day, -1))}
        aria-label={`Day before, ${shortDay(addDays(day, -1))}`}
      >
        <Icon name="prev" />
      </Link>
      <DayPicker day={day} today={today} path={path} />
      <Link
        className="round"
        href={to(addDays(day, 1))}
        aria-label={`Day after, ${shortDay(addDays(day, 1))}`}
      >
        <Icon name="next" />
      </Link>
      {day === today ? null : (
        <Link className="btn small quiet" href={to(today)}>
          Today
        </Link>
      )}
    </div>
  );
}
