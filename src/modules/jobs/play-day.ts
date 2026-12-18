import 'server-only';
import { sql } from 'drizzle-orm';
import type { Db } from '@/db';
import { dayRange, istDay } from '@/lib/ist';
import { SYSTEM } from '@/modules/access';
import { BookingError, stepVisit, type Step } from '@/modules/scheduling';

/*
 * FOR THE DEMO ONLY. A real clinic's day moves because the front desk checks people in and the
 * physios finish their sessions. In the demo nobody does, so an hour after the sample data is
 * built every visit would read "Late". With DEMO_PLAY_DAY=true this plays the desk's part: as the
 * clock passes a visit it is checked in, started and finished through the same `stepVisit` the
 * buttons use, so sessions are used up and every step is in the audit trail, marked as the
 * app's own work. A real clinic leaves the setting off.
 */

/** Minutes before its time that an early client is checked in. */
const EARLY_MIN = 10;
/** Minutes after its time before a visit is started. Until then it may show as "late". */
const START_AFTER_MIN = 5;
/** About one visit in this many is marked "did not come". */
const NO_SHOW_ONE_IN = 25;

export interface PlayVisit {
  id: string;
  status: string;
  startsAt: Date;
  endsAt: Date;
}

/** The same visit always gets the same number, so a visit never flips between two fates. */
function lot(id: string): number {
  return Number.parseInt(id.replace(/-/g, '').slice(-4), 16) || 0;
}

/** What the desk would have done with this visit by now, or null to leave it as it is. */
export function stepFor(visit: PlayVisit, now: Date): Step | null {
  const at = now.getTime();
  const starts = visit.startsAt.getTime();
  const ends = visit.endsAt.getTime();
  if (ends <= at) {
    return visit.status === 'booked' && lot(visit.id) % NO_SHOW_ONE_IN === 0 ? 'no_show' : 'finish';
  }
  if (starts + START_AFTER_MIN * 60_000 <= at) {
    return visit.status === 'in_session' ? null : 'start';
  }
  // Half the clients arrive a little early and wait.
  if (visit.status === 'booked' && starts - EARLY_MIN * 60_000 <= at && lot(visit.id) % 2 === 0) {
    return 'arrive';
  }
  return null;
}

/**
 * Moves today's visits along to where they would stand at `now`. Safe to run as often as you
 * like: a visit already where it should be is left alone. Returns how many visits it moved.
 */
export async function playDay(db: Db, now = new Date(), limit = 150): Promise<number> {
  const [from, to] = dayRange(istDay(now)).map((at) => at.toISOString());
  const soon = new Date(now.getTime() + EARLY_MIN * 60_000).toISOString();
  const rows = await db.execute<{
    id: string;
    status: string;
    starts_at: string;
    ends_at: string;
  }>(sql`
    select id, status, starts_at, ends_at
      from appointment
     where starts_at >= ${from}::timestamptz and starts_at < ${to}::timestamptz
       and starts_at <= ${soon}::timestamptz
       and status in ('booked', 'arrived', 'in_session')
     order by starts_at, id`);
  let played = 0;
  for (const row of rows) {
    if (played >= limit) break;
    const step = stepFor(
      {
        id: row.id,
        status: row.status,
        startsAt: new Date(row.starts_at),
        endsAt: new Date(row.ends_at),
      },
      now,
    );
    if (!step) continue;
    try {
      await stepVisit(db, SYSTEM, { appointmentId: row.id, step }, now);
      played += 1;
    } catch (error) {
      // Someone at the desk got there first, or the visit was moved: nothing to do for this one.
      if (!(error instanceof BookingError)) throw error;
    }
  }
  return played;
}
