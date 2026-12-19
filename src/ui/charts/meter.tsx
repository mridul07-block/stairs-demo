import type { CSSProperties } from 'react';

export interface MeterProps {
  /** How much is left, or done: sessions left, hours booked. */
  value: number;
  /** Out of how much. */
  total: number;
  /** Read out in place of the picture: "7 of 12 sessions left". */
  label: string;
  /** The colour of what is counted. Left out, it is ink. */
  tone?: 'phy' | 'str' | 'mas' | 'run' | 'warn';
}

/** Up to this many, the meter is drawn as one step for each; more, as one bar. */
const MOST_STEPS = 24;

/**
 * A small meter for a table cell: one step for each session, the ones counted filled in, or a
 * single bar when there are too many to draw one by one.
 */
export function Meter({ value, total, label, tone }: MeterProps) {
  const className = ['meter', tone].filter(Boolean).join(' ');
  if (!(total > 0)) return null;
  const filled = Math.max(0, Math.min(value, total));
  if (total <= MOST_STEPS) {
    return (
      <div className={`${className} pips`} role="img" aria-label={label}>
        {Array.from({ length: total }, (_, i) => (
          <i key={i} className={i < filled ? 'on' : undefined} />
        ))}
      </div>
    );
  }
  return (
    <div
      className={className}
      role="img"
      aria-label={label}
      style={{ '--fill': `${(filled / total) * 100}%` } as CSSProperties}
    >
      <i />
    </div>
  );
}
