import { rupees } from './format';
import { share } from './geometry';
import { Tip } from './tip';

export interface PairRow {
  name: string;
  /** A short line under the name: "Best ad. Put more here." */
  say?: string;
  /** The two amounts, on one scale. In paise unless `format` says otherwise. */
  a: number;
  b: number;
}

export interface PairSide {
  /** In the key under the chart: "Spent on the ad". */
  name: string;
  /** After the amount in the tooltip: "spent". */
  word: string;
  /** Written in place of the amount when it is zero: "Nothing sold". */
  none?: string;
}

export interface PairsProps {
  rows: PairRow[];
  /** The first, grey bar of each row. */
  a: PairSide;
  /** The second, blue bar of each row. */
  b: PairSide;
  /** How an amount is written. Left out, it is paise as rupees. */
  format?: (value: number) => string;
}

/** Two bars for each row, all on one scale, so that one amount can be held against the other. */
export function Pairs({ rows, a, b, format = rupees }: PairsProps) {
  const top = Math.max(0, ...rows.flatMap((row) => [row.a, row.b]));
  const bar = (side: 'a' | 'b', value: number, none?: string) => (
    <span className={`p ${side}`}>
      <i style={{ width: `${share(value, top)}%` }} />
      <em>{value === 0 && none ? none : format(value)}</em>
    </span>
  );
  return (
    <>
      <ul className="pairs">
        {rows.map((row, i) => (
          <li
            key={`${row.name}-${i}`}
            data-tip={`${format(row.a)} ${a.word}, ${format(row.b)} ${b.word}`}
            data-tip-note={row.name}
          >
            <div className="who">
              <strong>{row.name}</strong>
              {row.say ? <span>{row.say}</span> : null}
            </div>
            <div>
              {bar('a', row.a, a.none)}
              {bar('b', row.b, b.none)}
            </div>
          </li>
        ))}
      </ul>
      <p className="line-key">
        <span>
          <i className="k-a" />
          {a.name}
        </span>
        <span>
          <i className="k-b" />
          {b.name}
        </span>
      </p>
      <Tip />
    </>
  );
}
