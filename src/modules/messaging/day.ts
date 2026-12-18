import 'server-only';
import { sql } from 'drizzle-orm';
import type { Db, Tx } from '@/db';
import { addDays, dayRange, shortDay } from '@/lib/ist';
import { rupees } from '@/lib/money';

/** The owner's evening summary: one day across all branches, counted straight from the tables. */
export interface DaySummary {
  day: string;
  done: number;
  missed: number;
  collectedPaise: number;
  newEnquiries: number;
  waiting: number;
  tomorrow: number;
}

export async function daySummary(db: Db | Tx, day: string): Promise<DaySummary> {
  const [from, to] = dayRange(day).map((at) => at.toISOString());
  const [, nextTo] = dayRange(addDays(day, 1)).map((at) => at.toISOString());
  const [row] = await db.execute<{
    done: string;
    missed: string;
    collected: string;
    enquiries: string;
    waiting: string;
    tomorrow: string;
  }>(sql`
    select
      (select count(*) from appointment
        where status = 'done' and starts_at >= ${from}::timestamptz
          and starts_at < ${to}::timestamptz) as done,
      (select count(*) from appointment
        where status = 'no_show' and starts_at >= ${from}::timestamptz
          and starts_at < ${to}::timestamptz) as missed,
      (select coalesce(sum(amount_paise), 0) from payment
        where received_at >= ${from}::timestamptz and received_at < ${to}::timestamptz) as collected,
      (select count(*) from lead
        where first_message_at >= ${from}::timestamptz
          and first_message_at < ${to}::timestamptz) as enquiries,
      (select count(*) from conversation c
        where c.lead_id is not null and c.state <> 'closed'
          and (select m.direction from message m where m.conversation_id = c.id
                order by m.created_at desc limit 1) = 'in') as waiting,
      (select count(*) from appointment
        where status = 'booked' and starts_at >= ${to}::timestamptz
          and starts_at < ${nextTo}::timestamptz) as tomorrow`);
  return {
    day,
    done: Number(row?.done ?? 0),
    missed: Number(row?.missed ?? 0),
    collectedPaise: Number(row?.collected ?? 0),
    newEnquiries: Number(row?.enquiries ?? 0),
    waiting: Number(row?.waiting ?? 0),
    tomorrow: Number(row?.tomorrow ?? 0),
  };
}

/** The summary as the values of the `day_summary` message, in its order. */
export function summaryValues(summary: DaySummary): string[] {
  return [
    shortDay(summary.day),
    String(summary.done),
    String(summary.missed),
    rupees(summary.collectedPaise),
    String(summary.newEnquiries),
    String(summary.waiting),
    String(summary.tomorrow),
  ];
}
