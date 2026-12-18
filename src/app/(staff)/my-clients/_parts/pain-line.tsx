import { dateLabel } from '@/lib/ist';
import { painSentence, type PainPoint } from '@/modules/care';

/** The most visits drawn. Longer histories show their latest part; the sentence covers them all. */
const MOST = 24;
const W = 300;
const H = 110;

/**
 * Pain over visits: one sentence, a small line, and every number written out underneath, so the
 * line is never the only way to read it. For server pages (it reads the care module).
 */
export function PainLine({ points, today }: { points: readonly PainPoint[]; today?: string }) {
  if (points.length === 0) return <p className="note">{painSentence(points)}</p>;
  const shown = points.slice(-MOST);
  const x = (index: number) => 12 + (index * (W - 24)) / Math.max(1, shown.length - 1);
  const y = (pain: number) => 18 + ((10 - pain) / 10) * (H - 40);
  const first = shown[0];
  const last = shown.at(-1);
  return (
    <div className="pain-block">
      <p className="pain-say">{painSentence(points)}</p>
      {shown.length >= 2 && first && last ? (
        <svg
          className="pain"
          viewBox={`0 0 ${W} ${H}`}
          role="img"
          aria-label={`Pain at each visit, oldest first: ${shown.map((point) => point.pain).join(', ')}`}
        >
          {[0, 10].map((value) => (
            <line key={value} x1="0" x2={W} y1={y(value)} y2={y(value)} />
          ))}
          <polyline
            points={shown.map((point, index) => `${x(index)},${y(point.pain)}`).join(' ')}
          />
          {shown.map((point, index) => (
            <circle key={`${point.day} ${index}`} cx={x(index)} cy={y(point.pain)} r="4">
              <title>{`${dateLabel(point.day, today)}: ${point.pain}`}</title>
            </circle>
          ))}
          <text x={x(0) - 4} y={y(first.pain) - 10}>
            {first.pain}
          </text>
          <text x={x(shown.length - 1) - 4} y={y(last.pain) - 10}>
            {last.pain}
          </text>
          <text className="axis" x="0" y={H - 2}>
            {shown.length < points.length ? 'Earlier visit' : 'First visit'}
          </text>
          <text className="axis" x={W} y={H - 2} textAnchor="end">
            Latest visit
          </text>
        </svg>
      ) : null}
      <ol className="pain-list" aria-label="Pain score at each visit">
        {shown.map((point, index) => (
          <li key={`${point.day} ${index}`}>
            <span>{dateLabel(point.day, today)}</span>
            <b>{point.pain}</b>
          </li>
        ))}
      </ol>
      {shown.length < points.length ? (
        <p className="note">The latest {shown.length} visits with a score are listed.</p>
      ) : null}
    </div>
  );
}
