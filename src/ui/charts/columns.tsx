import Link from 'next/link';
import type { CSSProperties } from 'react';
import { whole } from './format';
import { columnsTop, share } from './geometry';
import { Tip, type TipText } from './tip';

export interface ColumnItem {
  /** Written under the column. */
  name: string;
  value: number;
  /** 'now' is the column for the present (dark); 'high' is one that needs a look (amber). */
  tone?: 'now' | 'high';
  /** Makes the column a link. */
  href?: string;
  /** Left out, the tooltip is the value with the name under it. */
  tip?: TipText;
}

export interface ColumnLimit {
  value: number;
  /** Written on the line: "All 396 hours we have". */
  name: string;
}

export interface ColumnsProps {
  items: ColumnItem[];
  /** How a value is written over its column and read out. Left out, it is the whole number. */
  format?: (value: number) => string;
  /** A dashed line across the chart. The values are then written inside the columns. */
  limit?: ColumnLimit;
  /** The value at the top edge. Left out, it is the tallest column or the limit, plus headroom. */
  max?: number;
}

/** Columns side by side, each with its value and its name, and an optional limit line. */
export function Columns({ items, format = whole, limit, max }: ColumnsProps) {
  const top =
    max ??
    columnsTop(
      items.map((item) => item.value),
      limit?.value,
    );
  return (
    <div
      className={limit ? 'cols limited' : 'cols'}
      style={{ '--n': items.length } as CSSProperties}
    >
      <div className="cols-plot">
        {limit ? (
          <div className="limit" style={{ bottom: `${share(limit.value, top)}%` }}>
            <span>{limit.name}</span>
          </div>
        ) : null}
        {items.map((item, i) => {
          const value = format(item.value);
          const tip = item.tip ?? { main: value, note: item.name };
          const mark = {
            className: item.tone ? `c ${item.tone}` : 'c',
            'data-tip': tip.main,
            'data-tip-note': tip.note,
            'aria-label': `${item.name}: ${value}`,
          };
          const column = (
            <>
              <b>{value}</b>
              <i style={{ height: `${share(item.value, top)}%` }} />
            </>
          );
          return item.href ? (
            <Link key={`${item.name}-${i}`} href={item.href} {...mark}>
              {column}
            </Link>
          ) : (
            <button key={`${item.name}-${i}`} type="button" {...mark}>
              {column}
            </button>
          );
        })}
      </div>
      <div className="cols-names">
        {items.map((item, i) => (
          <span key={`${item.name}-${i}`}>{item.name}</span>
        ))}
      </div>
      <Tip />
    </div>
  );
}
