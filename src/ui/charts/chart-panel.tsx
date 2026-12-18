'use client';

import { useState, type ReactNode } from 'react';

/** The same numbers as the chart, as rows of cells. The first row is the headings. */
export type ChartTable = (string | number)[][];

export interface ChartPanelProps {
  /** The heading. Also names the table for people who use a screen reader. */
  title: string;
  /** One quiet line under the heading. */
  note?: ReactNode;
  /** Sits at the right of the heading: a period switch, a link. */
  side?: ReactNode;
  /** What "Show as table" shows in place of the chart. */
  table: ChartTable;
  /** The chart. */
  children: ReactNode;
  /** Extra classes on the panel, for example "wide" or "day". */
  className?: string;
  id?: string;
}

/** A panel with a heading, a chart, and a button that swaps the chart for the same numbers in a table. */
export function ChartPanel({ title, note, side, table, children, className, id }: ChartPanelProps) {
  const [asTable, setAsTable] = useState(false);
  const [heads = [], ...rows] = table;
  return (
    <section className={['panel', 'chart', className].filter(Boolean).join(' ')} id={id}>
      <div className="panel-head">
        <div>
          <h2>{title}</h2>
          {note ? <p>{note}</p> : null}
        </div>
        {side}
      </div>
      {asTable ? (
        <div className="table-wrap">
          <table>
            <caption className="sr">{title}</caption>
            <thead>
              <tr>
                {heads.map((head, x) => (
                  <th key={x} scope="col">
                    {head}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row, y) => (
                <tr key={y}>
                  {row.map((cell, x) => (
                    <td key={x}>{cell}</td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        children
      )}
      <button
        type="button"
        className="as-table"
        onClick={() => {
          setAsTable((open) => !open);
        }}
      >
        {asTable ? 'Show as chart' : 'Show as table'}
      </button>
    </section>
  );
}
