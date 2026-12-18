'use client';

import { Fragment, useEffect, useRef, useState } from 'react';
import { axisRupees, lakh } from './format';
import {
  clamp,
  linePath,
  niceTicks,
  scaleX,
  scaleY,
  slotAt,
  stepPoints,
  STEPS_FRAME,
} from './geometry';
import { hideTip, showTip, Tip, type TipText } from './tip';

export interface StepDay {
  /** The day in full, for the tooltip: "Friday 18 December". */
  name: string;
  /** The day under the axis: "18", or "Fri". */
  short: string;
  /** The running total up to the end of this day, in paise. */
  sum: number;
}

export interface StepsProps {
  /** This period, a day at a time, up to today. */
  days: StepDay[];
  /** The period before, drawn dotted behind it. May be longer or shorter. */
  before: StepDay[];
  /** What the chart shows, for people who cannot see it: "Money received this month: ₹19.8 lakh". */
  label: string;
  /** The names of the two lines, in the key and the tooltip: "This month", "Last month". */
  nowName: string;
  beforeName: string;
}

const F = STEPS_FRAME;

/**
 * Money adding up over a period: each day is one step up. Point along it, drag a finger along
 * it, or use the arrow keys, and it reads out that day's total next to the period before.
 */
export function Steps({ days, before, label, nowName, beforeName }: StepsProps) {
  const [at, setAt] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);

  const slots = Math.max(days.length, before.length, 1);
  const top = Math.max(0, ...days.map((day) => day.sum), ...before.map((day) => day.sum));
  const { max, ticks } = niceTicks(top);
  const x = scaleX(F, slots);
  const y = scaleY(F, max);
  const line = stepPoints(
    days.map((day) => day.sum),
    x,
    y,
  );
  const lineBefore = stepPoints(
    before.map((day) => day.sum),
    x,
    y,
  );
  const end = line.at(-1);
  const names = days.length >= before.length ? days : before;
  const every = slots > 12 ? 5 : 1;
  const slot = (F.width - F.left - F.right) / slots;
  const on = at !== null && at < slots ? at : null;

  const read = (k: number): TipText | null => {
    const day = days[k];
    const old = before[k];
    const name = (day ?? old)?.name;
    if (name === undefined) return null;
    const totals: string[] = [];
    if (day) totals.push(`${nowName}: ${lakh(day.sum)}`);
    if (old) totals.push(`${beforeName}: ${lakh(old.sum)}`);
    return { main: totals.join('. '), note: name };
  };
  const text = on === null ? null : read(on);

  const go = (wanted: number, el: HTMLElement) => {
    const k = clamp(wanted, 0, slots - 1);
    const words = read(k);
    if (k === on || !words) return;
    const rect = el.getBoundingClientRect();
    const scale = rect.width / F.width;
    setAt(k);
    showTip(words, rect.left + (F.left + (k + 0.5) * slot) * scale, rect.top + 60 * scale);
  };
  const point = (pointerX: number, el: HTMLElement) => {
    const rect = el.getBoundingClientRect();
    go(slotAt(pointerX, rect.left, rect.width, slots), el);
  };
  const leave = () => {
    setAt(null);
    hideTip();
  };

  // After a touch the day stays lit, as the tooltip does, until the page moves or is touched elsewhere.
  const lit = at !== null;
  useEffect(() => {
    if (!lit) return undefined;
    const away = (event: PointerEvent) => {
      if (event.target instanceof Node && box.current?.contains(event.target)) return;
      setAt(null);
    };
    const moved = () => {
      setAt(null);
    };
    document.addEventListener('pointerdown', away);
    window.addEventListener('scroll', moved, { passive: true, capture: true });
    return () => {
      document.removeEventListener('pointerdown', away);
      window.removeEventListener('scroll', moved, { capture: true });
    };
  }, [lit]);

  return (
    <>
      <div
        className="steps"
        ref={box}
        tabIndex={0}
        role="group"
        aria-label={`${label}. Use the left and right arrow keys to read each day.`}
        data-tip-own=""
        onPointerMove={(event) => {
          point(event.clientX, event.currentTarget);
        }}
        onPointerDown={(event) => {
          point(event.clientX, event.currentTarget);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType === 'mouse') leave();
        }}
        onFocus={(event) => {
          if (event.currentTarget.matches(':focus-visible'))
            go(days.length - 1, event.currentTarget);
        }}
        onBlur={leave}
        onKeyDown={(event) => {
          if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
          event.preventDefault();
          go((on ?? days.length - 1) + (event.key === 'ArrowRight' ? 1 : -1), event.currentTarget);
        }}
      >
        <svg viewBox={`0 0 ${F.width} ${F.height}`} aria-hidden="true">
          {ticks.map((tick) => (
            <Fragment key={tick}>
              <line className="grid" x1={F.left} x2={F.width - F.right} y1={y(tick)} y2={y(tick)} />
              <text className="axis" x={F.left - 10} y={y(tick) + 5} textAnchor="end">
                {axisRupees(tick)}
              </text>
            </Fragment>
          ))}
          {names.map((day, i) =>
            i % every === 0 ? (
              <text
                key={`${day.name}-${i}`}
                className="axis"
                x={Math.round((x(i) + x(i + 1)) * 5) / 10}
                y={F.height - 8}
                textAnchor="middle"
              >
                {day.short}
              </text>
            ) : null,
          )}
          {lineBefore.length ? <path className="before" d={linePath(lineBefore)} /> : null}
          {line.length ? (
            <>
              <path className="fill" d={`${linePath(line)}V${y(0)}Z`} />
              <path className="now" d={linePath(line)} />
            </>
          ) : null}
          {end ? <circle className="end" cx={end[0]} cy={end[1]} r={5} /> : null}
          <rect
            className={on === null ? 'cursor' : 'cursor on'}
            x={on === null ? 0 : x(on)}
            y={F.top}
            width={slot.toFixed(1)}
            height={F.height - F.top - F.bottom}
          />
        </svg>
        <span className="sr" aria-live="polite">
          {text ? `${text.note ?? ''}. ${text.main}` : ''}
        </span>
      </div>
      <p className="line-key">
        <span>
          <i className="k-now" />
          {nowName}
        </span>
        <span>
          <i className="k-before" />
          {beforeName}
        </span>
      </p>
      <Tip />
    </>
  );
}
