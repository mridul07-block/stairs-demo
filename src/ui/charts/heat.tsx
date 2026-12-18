import { Fragment, type CSSProperties } from 'react';
import { heatStep } from './geometry';
import { Tip } from './tip';

export interface HeatProps {
  /** Down the side: "Mon", "Tue". */
  rows: string[];
  /** Along the top: "9 am", "10 am". On a phone the "am" and "pm" are dropped. */
  cols: string[];
  /** One number for every square, 0 to 100: `values[row][col]`. A missing one leaves a gap. */
  values: number[][];
  /** After the number where it is read out or pointed at: "86% full". */
  unit?: string;
  /** The two ends of the key under the grid. */
  low?: string;
  high?: string;
}

const AM_PM = / (am|pm)$/;

/** A grid of squares, darker where the number is higher. The number is written in every square. */
export function Heat({
  rows,
  cols,
  values,
  unit = '% full',
  low = 'Quiet',
  high = 'Full',
}: HeatProps) {
  return (
    <>
      <div className="heat" style={{ '--n': cols.length } as CSSProperties}>
        <span />
        {cols.map((col, x) => {
          const half = AM_PM.exec(col)?.[0];
          return (
            <span key={`${col}-${x}`} className="heat-h">
              {half ? col.slice(0, -half.length) : col}
              {half ? <span className="ampm">{half}</span> : null}
            </span>
          );
        })}
        {rows.map((row, y) => (
          <Fragment key={`${row}-${y}`}>
            <span className="heat-d">{row}</span>
            {cols.map((col, x) => {
              const value = values[y]?.[x];
              if (value === undefined) return <span key={`${col}-${x}`} />;
              return (
                <button
                  key={`${col}-${x}`}
                  type="button"
                  className={`h${heatStep(value)}`}
                  data-tip={`${value}${unit}`}
                  data-tip-note={`${row}, ${col}`}
                  aria-label={`${row}, ${col}: ${value}${unit}`}
                >
                  {value}
                </button>
              );
            })}
          </Fragment>
        ))}
      </div>
      <p className="heat-key">
        <span>{low}</span>
        {([1, 2, 3, 4, 5] as const).map((step) => (
          <i key={step} className={`h${step}`} />
        ))}
        <span>{high}</span>
      </p>
      <Tip />
    </>
  );
}
