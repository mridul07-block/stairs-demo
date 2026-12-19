import { hourLabel } from './format';

export type TrackState = 'done' | 'now' | 'late' | 'come';

export interface TrackVisit {
  id: string;
  /** Hours since midnight, for example 13.5. */
  at: number;
  hours: number;
  state: TrackState;
  /** Read out on hover: "12:00 pm, Zoya Fernandes, late". */
  label: string;
}

export interface TrackLane {
  name: string;
  visits: TrackVisit[];
}

export interface TrackProps {
  lanes: TrackLane[];
  from: number;
  to: number;
  /** Hours since midnight now, when the day shown is today. */
  now?: number;
}

/** Room between a lane's edge and its bars, in px. */
const INSET = 5;

/** Visits at the same time sit side by side in thin rows of the lane, never on top of each other. */
function packed(visits: TrackVisit[]): { visit: TrackVisit; row: number; rows: number }[] {
  const ends: number[] = [];
  const placed = [...visits]
    .sort((a, b) => a.at - b.at)
    .map((visit) => {
      let row = ends.findIndex((end) => end <= visit.at);
      if (row === -1) row = ends.push(0) - 1;
      ends[row] = visit.at + visit.hours;
      return { visit, row };
    });
  return placed.map((one) => ({ ...one, rows: Math.max(1, ends.length) }));
}

/**
 * The day across: one lane for each branch, one bar for each visit, and a line for now.
 * Finished visits are pale, visits now are solid, late ones turn gold.
 */
export function Track({ lanes, from, to, now }: TrackProps) {
  const span = Math.max(1, to - from);
  const at = (hour: number) => `${((hour - from) / span) * 100}%`;
  const marks = Array.from({ length: Math.floor(span / 2) + 1 }, (_, i) => from + i * 2);
  return (
    <div className="floor-chart" aria-hidden="true">
      <div className="floor-track">
        {lanes.map((lane) => (
          <div className="floor-lane" key={lane.name}>
            <span className="floor-name">
              {lane.name}
              <em>{lane.visits.length}</em>
            </span>
            <div className="floor-run">
              {packed(lane.visits).map(({ visit, row, rows }) => (
                <i
                  key={visit.id}
                  className={`fv ${visit.state}`}
                  title={visit.label}
                  style={{
                    left: at(visit.at),
                    width: `calc(${at(from + visit.hours)} - 3px)`,
                    top: `calc(${INSET}px + (100% - ${INSET * 2}px) * ${row / rows})`,
                    height: `calc((100% - ${INSET * 2}px) / ${rows} - 3px)`,
                  }}
                />
              ))}
            </div>
          </div>
        ))}
        {now !== undefined && now >= from && now <= to ? (
          <div className="floor-now">
            <span style={{ left: at(now) }}>Now</span>
          </div>
        ) : null}
      </div>
      <div className="floor-hours">
        {marks.map((hour) => (
          <span key={hour} style={{ left: at(hour) }}>
            {hourLabel(hour)}
          </span>
        ))}
      </div>
    </div>
  );
}
