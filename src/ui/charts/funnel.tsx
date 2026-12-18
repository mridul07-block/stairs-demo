import type { CSSProperties } from 'react';
import { whole } from './format';
import { funnelPaths, percent, share } from './geometry';
import { Tip } from './tip';

export interface FunnelStage {
  name: string;
  /** How many are left at this stage. */
  value: number;
}

export interface FunnelProps {
  /** The stages in order, the widest first. The first five each have their own shade. */
  stages: FunnelStage[];
  /** What is counted, for the tooltip: "412 people". */
  unit?: string;
}

/** How many are left at each stage, as a band that narrows, with the numbers written under it. */
export function Funnel({ stages, unit = 'people' }: FunnelProps) {
  const counts = stages.map((stage) => stage.value);
  const top = Math.max(0, ...counts);
  const paths = funnelPaths(counts);
  const kept = (i: number) => percent(stages[i]?.value ?? 0, stages[i - 1]?.value ?? 0);
  return (
    <div className="funnel-chart">
      <svg viewBox="0 0 720 190" preserveAspectRatio="none" aria-hidden="true">
        {stages.map((stage, i) => (
          <path
            key={`${stage.name}-${i}`}
            className={`f${Math.min(i, 4)}`}
            d={paths[i]}
            data-tip={`${whole(stage.value)} ${unit}${i ? `, ${kept(i)}% of the step before` : ''}`}
            data-tip-note={stage.name}
          />
        ))}
      </svg>
      <ul style={{ '--n': stages.length } as CSSProperties}>
        {stages.map((stage, i) => (
          <li
            key={`${stage.name}-${i}`}
            style={{ '--w': `${share(stage.value, top)}%` } as CSSProperties}
          >
            <b>{whole(stage.value)}</b>
            <span>{stage.name}</span>
            <small>{i ? `${kept(i)}% go on` : '\u00a0'}</small>
          </li>
        ))}
      </ul>
      <Tip />
    </div>
  );
}
