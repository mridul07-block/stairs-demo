import type { CSSProperties, ReactNode } from 'react';
import { whole } from './format';
import { clamp, percent } from './geometry';
import { Tip, type TipText } from './tip';

export interface FullnessRow {
  name: string;
  /** How much is taken, and how much there is: hours booked, hours available. */
  used: number;
  have: number;
  /** Left out, the tooltip is "352 of 396 hours booked" with the name under it. */
  tip?: TipText;
}

export interface FullnessProps {
  rows: FullnessRow[];
  /** Where the mark stands on every bar, in per cent. */
  mark?: number;
  /** Written under the mark. Left out, it is "Aim for 80%" with the mark's own number. */
  markName?: string;
  /** A bar fuller than this, in per cent, is drawn in the "look at this" colour. */
  highAbove?: number;
  /** What is counted, for the tooltip: "352 of 396 hours booked". */
  unit?: string;
  /** One line of advice under the bars. */
  advice?: ReactNode;
}

/** One bar for each row, showing how full it is, with a mark at the level to aim for. */
export function Fullness({
  rows,
  mark = 80,
  markName,
  highAbove = 85,
  unit = 'hours booked',
  advice,
}: FullnessProps) {
  const at = clamp(mark, 0, 100);
  return (
    <>
      <ul className="full" style={{ '--mark': `${at}%` } as CSSProperties}>
        {rows.map((row, i) => {
          const full = percent(row.used, row.have);
          const tip = row.tip ?? {
            main: `${whole(row.used)} of ${whole(row.have)} ${unit}`,
            note: row.name,
          };
          return (
            <li key={`${row.name}-${i}`} data-tip={tip.main} data-tip-note={tip.note}>
              <span>{row.name}</span>
              <div className={full > highAbove ? 'track high' : 'track'}>
                <i style={{ width: `${clamp(full, 0, 100)}%` }} />
              </div>
              <b>{full}%</b>
            </li>
          );
        })}
        <li className="aim">
          <span />
          <div>
            <em>{markName ?? `Aim for ${at}%`}</em>
          </div>
          <b />
        </li>
      </ul>
      {advice ? <p className="say">{advice}</p> : null}
      <Tip />
    </>
  );
}
