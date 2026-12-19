'use client';

import Link from 'next/link';
import { useEffect, useRef, useState, type FocusEvent } from 'react';
import { whole } from './format';
import { arcPath, ringPoint, slices } from './geometry';

export interface RingPart {
  name: string;
  value: number;
  /** Any CSS colour, for example one from HUE. The name beside it says what it means. */
  color: string;
  /** The value in words, for example "₹4.2 lakh". Left out, it is the whole number. */
  label?: string;
  /** Where a click on this part's row in the legend goes. */
  href?: string;
}

export interface RingProps {
  /** 2 to 5 parts of one total, in the order they are drawn, clockwise from the top. */
  parts: RingPart[];
  /** What the picture shows, read out with every part: "Visits today". */
  label: string;
  /** The two lines in the middle of a ring: the figure, and what it counts. A pie has no middle. */
  total?: { value: string; note: string };
  /** Radius of the hole, out of 100. 0 draws a pie, with its share written on each slice. */
  inner?: number;
}

const OUTER = 96;

/**
 * Parts of one total, as a ring or a pie, with a legend. Point at a part, tap it, or move to its
 * row with the keyboard: the others fade and the middle of the ring reads that part.
 */
export function Ring({ parts, label, total, inner = 62 }: RingProps) {
  const [picked, setPicked] = useState<number | null>(null);
  const box = useRef<HTMLDivElement>(null);
  const arcs = slices(parts.map((part) => part.value));
  const say = (part: RingPart) => part.label ?? whole(part.value);
  const on = picked !== null && picked < parts.length ? picked : null;
  const part = on === null ? undefined : parts[on];
  const arc = on === null ? undefined : arcs[on];
  const middle = part && arc ? { value: say(part), note: `${part.name}, ${arc.percent}%` } : total;
  const empty = arcs.every((slice) => slice.to <= slice.from);

  // A part stays picked until the pointer is over something that is not a part of this ring.
  useEffect(() => {
    if (picked === null) return undefined;
    const over = (event: PointerEvent) => {
      const mark = event.target instanceof Element ? event.target.closest('[data-part]') : null;
      if (!mark || !box.current?.contains(mark)) setPicked(null);
    };
    document.addEventListener('pointerover', over);
    return () => {
      document.removeEventListener('pointerover', over);
    };
  }, [picked]);

  const row = (i: number) => ({
    className: on === i ? 'on' : undefined,
    'data-part': i,
    onPointerOver: () => {
      setPicked(i);
    },
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (event.currentTarget.matches(':focus-visible')) setPicked(i);
    },
    onBlur: () => {
      setPicked(null);
    },
  });

  return (
    <div className={on === null ? 'ring' : 'ring ring-picked'} ref={box}>
      <div className="ring-plot">
        <svg
          viewBox="0 0 200 200"
          role="img"
          aria-label={`${label}: ${parts.map((p) => `${p.name} ${say(p)}`).join(', ')}`}
        >
          {empty ? <path d={arcPath(0, 1, OUTER, inner)} fill="var(--track)" /> : null}
          {parts.map((p, i) => {
            const slice = arcs[i];
            const d = slice ? arcPath(slice.from, slice.to, OUTER, inner) : '';
            if (!slice || !d) return null;
            const [x, y] = ringPoint(62, (slice.from + slice.to) / 2);
            return (
              <g
                key={`${p.name}-${i}`}
                className={on === i ? 'slice on' : 'slice'}
                data-part={i}
                onPointerOver={() => {
                  setPicked(i);
                }}
              >
                <path d={d} fill={p.color} />
                {inner <= 0 && slice.percent >= 9 ? (
                  <text x={x} y={y}>
                    {slice.percent}%
                  </text>
                ) : null}
              </g>
            );
          })}
        </svg>
        {inner > 0 ? (
          <div className="ring-mid" aria-live="polite">
            <b>{middle?.value}</b>
            <span>{middle?.note}</span>
          </div>
        ) : null}
      </div>
      <ul className="ring-key">
        {parts.map((p, i) => {
          const words = (
            <>
              <i style={{ background: p.color }} />
              <span>{p.name}</span>
              <b>{say(p)}</b>
            </>
          );
          return (
            <li key={`${p.name}-${i}`}>
              {p.href ? (
                <Link href={p.href} {...row(i)}>
                  {words}
                </Link>
              ) : (
                <button
                  type="button"
                  {...row(i)}
                  onClick={() => {
                    setPicked(i);
                  }}
                >
                  {words}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
