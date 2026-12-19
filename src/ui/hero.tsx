import Link from 'next/link';
import type { ReactNode } from 'react';
import { Spark } from './charts/spark';

export interface HeroStat {
  /** What it counts, in a few words. */
  label: string;
  /** The figure, already in words: "176", "₹19.5". */
  value: string;
  /** A short word after the figure: "lakh", "%". */
  unit?: string;
  /** One line under the figure. */
  note?: string;
  /** Colours the note: good news or bad. */
  trend?: 'up' | 'down';
  /** The dot beside the label, in a service colour. */
  dot: 'phy' | 'str' | 'mas' | 'run' | 'ink';
  /** Where a click on the figure goes. */
  href?: string;
  /** How the figure moved, oldest first, drawn as a small line under it. */
  spark?: number[];
}

/**
 * The top of a role's first screen, set like a page of a magazine: the date in small capitals,
 * one sentence that says how the day is going (an <em> in it is set in the brand colour), a line
 * under it, and a row of key figures between two rules.
 */
export function Hero({
  eyebrow,
  title,
  sub,
  side,
  stats,
}: {
  eyebrow: string;
  title: ReactNode;
  sub?: ReactNode;
  side?: ReactNode;
  stats: HeroStat[];
}) {
  return (
    <header className="hero">
      <div className="hero-top">
        <span className="eyebrow">{eyebrow}</span>
        {side ? <div className="side">{side}</div> : null}
      </div>
      <h1>{title}</h1>
      {sub ? <p className="lede">{sub}</p> : null}
      {stats.length > 0 ? (
        <div className="figs">
          {stats.map((stat) => {
            const inner = (
              <>
                <span className={`fig-k d-${stat.dot}`}>{stat.label}</span>
                <b>
                  {stat.value}
                  {stat.unit ? <small> {stat.unit}</small> : null}
                </b>
                {stat.note ? (
                  <span className={['fig-d', stat.trend].filter(Boolean).join(' ')}>
                    {stat.note}
                  </span>
                ) : null}
                {stat.spark ? <Spark values={stat.spark} /> : null}
              </>
            );
            return stat.href ? (
              <Link key={stat.label} className="fig" href={stat.href}>
                {inner}
              </Link>
            ) : (
              <div key={stat.label} className="fig">
                {inner}
              </div>
            );
          })}
        </div>
      ) : null}
    </header>
  );
}
