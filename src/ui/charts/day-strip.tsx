import Link from 'next/link';
import type { CSSProperties } from 'react';
import { clock, hourLabel } from './format';
import { dayPosition } from './geometry';
import { Tip } from './tip';

/** The services that have a colour of their own. */
export type Service = 'phy' | 'str' | 'mas' | 'run';

export interface StripVisit {
  id: string;
  /** When it starts, as an hour of the day in India time: 10.5 is 10:30 am. */
  at: number;
  /** How long it lasts, in hours. Left out, it is one hour. */
  hours?: number;
  client: string;
  /** Its state in words: "In session". Read out, and shown when the visit is pointed at. */
  status: string;
  /** Over and done with: drawn white, so that what is still to come stands out. */
  done?: boolean;
  /** Makes the visit a link. Without it the visit is a button that calls `onOpen`. */
  href?: string;
}

export interface StripRow {
  /** The person whose day this row is. */
  name: string;
  /** Colours the row's visits. The key beside the chart says which colour is which service. */
  service: Service;
  visits: StripVisit[];
}

export interface DayStripProps {
  rows: StripRow[];
  /** The first and last hour drawn, as whole hours: 9 and 18 show 9 am up to 6 pm. */
  from?: number;
  to?: number;
  /** The hour it is now, as in `at`. A line marks it. Left out, or outside the day, no line. */
  now?: number;
  /** Called with a visit's id when its button is pressed. Only a client component can pass it. */
  onOpen?: (id: string) => void;
}

/** The day at one branch: a row for each person, a block for each visit, a line for now. */
export function DayStrip({ rows, from = 9, to = 18, now, onOpen }: DayStripProps) {
  const hours = Math.max(1, Math.round(to - from));
  const end = from + hours;
  const line = now !== undefined && now >= from && now <= end;
  const vars = {
    '--hours': hours,
    ...(line ? { '--now': `${dayPosition(now, from, end)}%` } : {}),
  };
  return (
    <div className={line ? 'strip' : 'strip no-now'} style={vars as CSSProperties}>
      <div className="strip-hours">
        <span />
        <div>
          {Array.from({ length: hours }, (_, i) => (
            <span key={i}>{hourLabel(from + i)}</span>
          ))}
        </div>
      </div>
      {rows.map((row, i) => (
        <div key={`${row.name}-${i}`} className="strip-row">
          <strong>{row.name}</strong>
          <div className="strip-line">
            {row.visits.map((visit) => {
              const time = clock(visit.at);
              const mark = {
                className: visit.done ? `${row.service} done` : row.service,
                style: {
                  left: `${dayPosition(visit.at, from, end)}%`,
                  ...(visit.hours === undefined ? {} : { '--span': visit.hours }),
                } as CSSProperties,
                'data-tip': visit.client,
                'data-tip-note': `${time}, ${visit.status.toLowerCase()}`,
                'aria-label': `${time}, ${visit.client}, ${visit.status}`,
              };
              return visit.href ? (
                <Link key={visit.id} href={visit.href} {...mark}>
                  {visit.client}
                </Link>
              ) : (
                <button
                  key={visit.id}
                  type="button"
                  {...mark}
                  onClick={() => {
                    onOpen?.(visit.id);
                  }}
                >
                  {visit.client}
                </button>
              );
            })}
          </div>
        </div>
      ))}
      <Tip />
    </div>
  );
}

/** The key for the colours of a day: one swatch and one name for each service. */
export function ServiceKey({ items }: { items: { service: Service; name: string }[] }) {
  return (
    <div className="key">
      {items.map((item) => (
        <span key={item.service} className={item.service}>
          {item.name}
        </span>
      ))}
    </div>
  );
}
