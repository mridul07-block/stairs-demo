import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { appDb } from '@/db';
import { addDays, clockOf, istDay, longDay, mondayOf, relativeDay } from '@/lib/ist';
import { can, requireAction } from '@/modules/access';
import {
  aimWords,
  averageFigures,
  branchFullness,
  CAPACITY_DEFAULTS,
  forecastInputs,
  fullPct,
  hoursOf,
  nextFreeTimes,
  painText,
  rateText,
  teamFigures,
  type FreeTime,
  type PersonFigures,
} from '@/modules/capacity';
import { currentBranch } from '@/modules/org';
import { getSettings } from '@/modules/settings';
import { ChartPanel, Fullness, whole } from '@/ui/charts';
import { Face } from '@/ui/face';
import { PageHead } from '@/ui/page-head';
import { Forecast } from './_parts/forecast';

export const metadata: Metadata = { title: 'Team' };

/** The screen is about one kind of service: the one STAIRS is short of hours for. */
const KIND = 'physio';
const SERVICE = 'physiotherapy';
const DAYS = 30;

const FACE_TONE: Record<string, 'phy' | 'str' | 'mas'> = {
  physio: 'phy',
  strength: 'str',
  massage: 'mas',
};

/** One figure with the branch average under it. */
function Figure({ label, value, average }: { label: string; value: ReactNode; average: string }) {
  return (
    <td data-label={label}>
      {value}
      <span>Branch {average}</span>
    </td>
  );
}

export default async function Page() {
  const user = await requireAction('team.view');
  const branch = await currentBranch(user);
  if (!branch) {
    return <PageHead title="Team" sub="You are not linked to a branch yet. Ask the owner." />;
  }
  const db = appDb();
  const now = new Date();
  const today = istDay(now);
  const monday = mondayOf(today);
  const rules = CAPACITY_DEFAULTS;
  const [settings, full, free, forecast, team] = await Promise.all([
    getSettings(),
    branchFullness(db, user, monday, KIND),
    nextFreeTimes(db, user, now, KIND),
    forecastInputs(db, user, now, KIND),
    teamFigures(db, user, branch.id, DAYS, now),
  ]);
  const target = settings['capacity.target_fullness_pct'];
  const week = `${longDay(monday)} to ${longDay(addDays(monday, 5))}`;
  const freeWords = (time: FreeTime | null | undefined): string =>
    time
      ? `${relativeDay(time.day, today)}, ${clockOf(time.startMin)}`
      : `Nothing free in the next ${settings['booking.days_ahead']} days`;

  // Health data: the pain column is drawn only for someone who may read it.
  const showPain = can(user.role, 'health.read');
  const average = averageFigures(team.map((person) => person.figures));
  const pain = (figures: PersonFigures): string =>
    painText(figures.painDrop, rules.fewClients) ??
    ((figures.painDrop?.clients ?? 0) === 0 ? 'not recorded' : 'too few visits');
  const notes = (figures: PersonFigures): string =>
    figures.notesOnTime.of === 0 && figures.workedMin > 0
      ? 'none expected'
      : rateText(figures.notesOnTime, rules.fewVisits);

  return (
    <>
      <PageHead
        title="Team"
        sub={`Hours of ${SERVICE} this week and in the next four, and the ${branch.name} team`}
      />

      {full.length === 0 ? (
        <section className="panel">
          <div className="panel-head">
            <h2>How full is each branch this week?</h2>
          </div>
          <p className="note">Nobody is on the roster for {SERVICE} yet, so there are no hours.</p>
        </section>
      ) : (
        <div className="row even">
          <ChartPanel
            title="How full is each branch this week?"
            note={`Hours of ${SERVICE} booked, ${week}`}
            table={[
              ['Branch', 'Hours booked', 'Hours available', 'How full', 'Next free time'],
              ...full.map((row) => [
                row.name,
                whole(hoursOf(row.bookedMin)),
                whole(hoursOf(row.availableMin)),
                `${fullPct(row.bookedMin, row.availableMin)}%`,
                freeWords(free.get(row.branchId)),
              ]),
            ]}
          >
            <Fullness
              rows={full.map((row) => ({
                name: row.name,
                used: hoursOf(row.bookedMin),
                have: hoursOf(row.availableMin),
              }))}
              mark={target}
              highAbove={target + 5}
            />
          </ChartPanel>

          <section className="panel">
            <div className="panel-head">
              <div>
                <h2>This week, branch by branch</h2>
                <p>
                  Hours available are the roster less leave. Hours booked are visits that are not
                  cancelled.
                </p>
              </div>
            </div>
            <div className="table-wrap">
              <table className="team-table">
                <thead>
                  <tr>
                    <th scope="col">Branch</th>
                    <th scope="col">Hours available</th>
                    <th scope="col">Hours booked</th>
                    <th scope="col">How full</th>
                    <th scope="col">Next free time</th>
                  </tr>
                </thead>
                <tbody>
                  {full.map((row) => {
                    const pct = fullPct(row.bookedMin, row.availableMin);
                    return (
                      <tr key={row.branchId}>
                        <td data-label="Branch">
                          <strong>{row.name}</strong>
                        </td>
                        <td data-label="Hours available">{whole(hoursOf(row.availableMin))}</td>
                        <td data-label="Hours booked">{whole(hoursOf(row.bookedMin))}</td>
                        <td data-label="How full">
                          {pct}%<span>{aimWords(pct, target)}</span>
                        </td>
                        <td data-label="Next free time">{freeWords(free.get(row.branchId))}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      <Forecast branches={forecast} currentId={branch.id} target={target} service={SERVICE} />

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>
              {branch.name} team, last {DAYS} days
            </h2>
            <p>In name order, not a ranking. Under each figure is the branch average.</p>
          </div>
        </div>
        {team.length === 0 ? (
          <p className="note">No physios or coaches are linked to {branch.name} yet.</p>
        ) : (
          <>
            <div className="table-wrap">
              <table className="team-table team-people">
                <thead>
                  <tr>
                    <th scope="col">Person</th>
                    <th scope="col">Hours worked</th>
                    <th scope="col">Clients seen</th>
                    <th scope="col">Clients who came</th>
                    <th scope="col">Booked again</th>
                    {showPain ? <th scope="col">Pain change, 0 to 10</th> : null}
                    <th scope="col">Notes on time</th>
                  </tr>
                </thead>
                <tbody>
                  {team.map((person) => (
                    <tr key={person.id}>
                      <td data-label="Person">
                        <span className="name">
                          <Face name={person.name} tone={FACE_TONE[person.kind ?? '']} />
                          <span>
                            <strong>{person.name}</strong>
                            <span>{person.title}</span>
                          </span>
                        </span>
                      </td>
                      <Figure
                        label="Hours worked"
                        value={whole(hoursOf(person.figures.workedMin))}
                        average={whole(hoursOf(average.workedMin))}
                      />
                      <Figure
                        label="Clients seen"
                        value={whole(person.figures.clients)}
                        average={whole(average.clients)}
                      />
                      <Figure
                        label="Clients who came"
                        value={rateText(person.figures.showUp, rules.fewVisits)}
                        average={rateText(average.showUp, rules.fewVisits)}
                      />
                      <Figure
                        label="Booked again"
                        value={rateText(person.figures.bookAgain, rules.fewClients)}
                        average={rateText(average.bookAgain, rules.fewClients)}
                      />
                      {showPain ? (
                        <Figure
                          label="Pain change, 0 to 10"
                          value={pain(person.figures)}
                          average={pain(average)}
                        />
                      ) : null}
                      <Figure
                        label="Notes on time"
                        value={notes(person.figures)}
                        average={notes(average)}
                      />
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="note">
              Clients who came: visits the client turned up for, out of those and the ones they
              missed without cancelling. Booked again: clients with another visit within{' '}
              {rules.bookAgainDays} days of their latest finished one.{' '}
              {showPain
                ? 'Pain change: each client’s first score with this person less their latest. '
                : null}
              Notes on time: written within {rules.noteHours} hours of the visit.
            </p>
          </>
        )}
      </section>
    </>
  );
}
