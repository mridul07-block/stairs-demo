import { linePath, type Point } from './geometry';

const W = 120;
const H = 30;

/** A small line of how a figure moved, the last point marked. Too few values draw nothing. */
export function Spark({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const low = Math.min(...values);
  const high = Math.max(...values);
  const span = high - low || 1;
  const points: Point[] = values.map((value, i) => [
    Number(((i / (values.length - 1)) * W).toFixed(1)),
    Number((H - 3 - ((value - low) / span) * (H - 6)).toFixed(1)),
  ]);
  const line = linePath(points);
  const last = points[points.length - 1] ?? [W, H];
  return (
    <svg className="spark" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" aria-hidden="true">
      <path className="spark-area" d={`${line}L${W} ${H}L0 ${H}Z`} />
      <path className="spark-line" d={line} vectorEffect="non-scaling-stroke" />
      <circle cx={last[0]} cy={last[1]} r="2.6" />
    </svg>
  );
}
