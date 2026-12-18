/* The maths behind the charts. No React and no page, so each function can be tested alone. */

export type Point = readonly [x: number, y: number];

const tidy = (n: number, places = 2): number => Number(n.toFixed(places)) + 0;

export function clamp(n: number, low: number, high: number): number {
  return Math.min(Math.max(n, low), high);
}

/** `part` out of `total` as a whole per cent. 0 when there is no total. Can pass 100. */
export function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** `part` out of `total` as a width or height, 0 to 100. A bar never grows out of its box. */
export function share(part: number, total: number): number {
  return total > 0 && part > 0 ? Math.min((part / total) * 100, 100) : 0;
}

/* ---- Ring and pie: a 200 by 200 picture, one full turn clockwise from the top. ---- */

const CENTRE = 100;
const FULL_TURN = 1 - 1e-9;

export interface Slice {
  /** Where the slice starts and ends, in turns: 0 is the top, 0.5 the bottom. */
  from: number;
  to: number;
  /** Its share of the total, as a whole per cent. */
  percent: number;
}

/** One slice per value, in order. Values below zero count as nothing; no total gives no slices. */
export function slices(values: readonly number[]): Slice[] {
  const sizes = values.map((v) => (v > 0 ? v : 0));
  const sum = sizes.reduce((a, b) => a + b, 0);
  let at = 0;
  return sizes.map((size) => {
    const from = at;
    at = sum > 0 ? at + size / sum : 0;
    return { from, to: at, percent: percent(size, sum) };
  });
}

export function ringPoint(radius: number, turn: number): Point {
  const angle = turn * 2 * Math.PI;
  return [tidy(CENTRE + radius * Math.sin(angle)), tidy(CENTRE - radius * Math.cos(angle))];
}

/**
 * The outline of one slice. `inner` is the radius of the hole; 0 gives a pie slice.
 * A slice with nothing in it has no outline (''). A slice that is the whole total is drawn as two
 * half turns, because an arc that ends where it starts draws nothing.
 */
export function arcPath(from: number, to: number, outer = 96, inner = 0): string {
  const span = to - from;
  if (!(span > 0)) return '';
  const at = (radius: number, turn: number) => ringPoint(radius, turn).join(' ');
  if (span >= FULL_TURN) {
    const circle = (r: number, sweep: 0 | 1) =>
      `M${at(r, from)}A${r} ${r} 0 1 ${sweep} ${at(r, from + 0.5)}A${r} ${r} 0 1 ${sweep} ${at(r, from)}Z`;
    return circle(outer, 1) + (inner > 0 ? circle(inner, 0) : '');
  }
  const big = span > 0.5 ? 1 : 0;
  const rim = `${at(outer, from)}A${outer} ${outer} 0 ${big} 1 ${at(outer, to)}`;
  return inner > 0
    ? `M${rim}L${at(inner, to)}A${inner} ${inner} 0 ${big} 0 ${at(inner, from)}Z`
    : `M${CENTRE} ${CENTRE}L${rim}Z`;
}

/* ---- Columns ---- */

/** The value at the top edge of a column chart: the tallest column or the limit, plus headroom. */
export function columnsTop(values: readonly number[], limit = 0): number {
  return Math.max(0, limit, ...values.filter((v) => Number.isFinite(v))) * 1.12;
}

/* ---- Axis ---- */

export interface Ticks {
  step: number;
  /** The top of the axis: the first tick at or above the largest value. */
  max: number;
  ticks: number[];
}

/** Round steps (1, 2, 2.5 or 5 times a power of ten) from 0 to just past `top`. */
export function niceTicks(top: number, most = 7): Ticks {
  if (!(top > 0) || !Number.isFinite(top)) return { step: 0, max: 0, ticks: [0] };
  const rough = top / Math.max(1, most);
  const power = 10 ** Math.floor(Math.log10(rough));
  const exact = (n: number) => Number(n.toPrecision(12));
  const step = exact(([1, 2, 2.5, 5].find((m) => m * power >= rough) ?? 10) * power);
  const count = Math.ceil(exact(top / step));
  const ticks = Array.from({ length: count + 1 }, (_, i) => exact(i * step));
  return { step, max: exact(count * step), ticks };
}

/* ---- Running total: a stepped line inside a frame with room for the axis labels. ---- */

export interface Frame {
  width: number;
  height: number;
  left: number;
  right: number;
  top: number;
  bottom: number;
}

export const STEPS_FRAME: Frame = {
  width: 720,
  height: 350,
  left: 64,
  right: 14,
  top: 16,
  bottom: 30,
};

/** Left edge of slot `i` when the plot is cut into `slots` equal slots. */
export function scaleX(frame: Frame, slots: number): (i: number) => number {
  const width = frame.width - frame.left - frame.right;
  return (i) => tidy(frame.left + (i / Math.max(1, slots)) * width, 1);
}

/** Height of a value on the plot. With no scale (`max` of 0) everything sits on the floor. */
export function scaleY(frame: Frame, max: number): (value: number) => number {
  const height = frame.height - frame.top - frame.bottom;
  return (value) => tidy(frame.top + (1 - (max > 0 ? value / max : 0)) * height, 1);
}

/**
 * The corners of a running-total line. Each day steps up at its left edge and stays level to its
 * right edge, so the last point is where the total stands now. No days, no points.
 */
export function stepPoints(
  sums: readonly number[],
  x: (i: number) => number,
  y: (value: number) => number,
): Point[] {
  if (sums.length === 0) return [];
  return [
    [x(0), y(0)],
    ...sums.flatMap((sum, i): Point[] => [
      [x(i), y(sum)],
      [x(i + 1), y(sum)],
    ]),
  ];
}

/** An SVG path through the points, in order. */
export function linePath(points: readonly Point[]): string {
  return points.length ? `M${points.map(([x, y]) => `${x} ${y}`).join('L')}` : '';
}

/** Which slot a pointer is over, from its place on the screen. Always a real slot. */
export function slotAt(
  pointerX: number,
  boxLeft: number,
  boxWidth: number,
  slots: number,
  frame: Frame = STEPS_FRAME,
): number {
  if (!(boxWidth > 0) || slots < 1) return 0;
  const inPicture = ((pointerX - boxLeft) / boxWidth) * frame.width;
  const slot = (frame.width - frame.left - frame.right) / slots;
  return clamp(Math.floor((inPicture - frame.left) / slot), 0, slots - 1);
}

/* ---- Funnel ---- */

/**
 * One band per stage, each as tall as its count against the largest and narrowing towards the
 * next stage. A band is never thinner than 10 units, so a stage with nobody left is still seen.
 */
export function funnelPaths(counts: readonly number[], width = 720, height = 190): string[] {
  const top = Math.max(0, ...counts);
  const slot = width / Math.max(1, counts.length);
  const mid = height / 2;
  const half = (n: number) => Math.max((share(n, top) / 100) * mid, 5);
  const n = (value: number) => String(tidy(value));
  return counts.map((count, i) => {
    const a = half(count);
    const b = half(counts[i + 1] ?? count);
    const x = i * slot;
    const [bend, back, end] = [n(x + slot * 0.55), n(x + slot * 0.45), n(x + slot - 3)];
    return `M${n(x)} ${n(mid - a)}C${bend} ${n(mid - a)} ${back} ${n(mid - b)} ${end} ${n(mid - b)}V${n(mid + b)}C${back} ${n(mid + b)} ${bend} ${n(mid + a)} ${n(x)} ${n(mid + a)}Z`;
  });
}

/* ---- Heat grid ---- */

/** How dark a square is, 1 (quiet) to 5 (full), from how full the hour is in per cent. */
export function heatStep(full: number): 1 | 2 | 3 | 4 | 5 {
  if (full >= 90) return 5;
  if (full >= 75) return 4;
  if (full >= 55) return 3;
  if (full >= 35) return 2;
  return 1;
}

/* ---- The day ---- */

/** How far along the day an hour is, in per cent: 10.5 between 9 and 18 is 16.67. */
export function dayPosition(hour: number, from: number, to: number): number {
  return to > from ? tidy(((hour - from) / (to - from)) * 100) : 0;
}

/* ---- Tooltip ---- */

const EDGE = 8;

/**
 * Where a tooltip of this size goes for a pointer at (x, y): centred above it, below it when
 * there is no room above, and never closer than 8 px to an edge of the window.
 */
export function placeTip(
  x: number,
  y: number,
  width: number,
  height: number,
  viewWidth: number,
  viewHeight: number,
): { left: number; top: number } {
  const left = Math.max(Math.min(x - width / 2, viewWidth - width - EDGE), EDGE);
  const above = y - height - 14;
  const top = above >= EDGE ? above : Math.max(Math.min(y + 18, viewHeight - height - EDGE), EDGE);
  return { left, top };
}
