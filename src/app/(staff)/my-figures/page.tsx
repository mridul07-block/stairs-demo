import type { Metadata } from 'next';
import { appDb } from '@/db';
import { can, requireAction } from '@/modules/access';
import {
  branchAverage,
  CAPACITY_DEFAULTS,
  hoursOf,
  notesWords,
  painWords,
  personFigures,
  rateText,
} from '@/modules/capacity';
import { currentBranch } from '@/modules/org';
import { getSettings } from '@/modules/settings';
import { whole } from '@/ui/charts';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'My figures' };

const DAYS = 30;

interface Line {
  name: string;
  /** What is counted, in one plain sentence. */
  means: string;
  mine: string;
  branch: string | null;
}

export default async function Page() {
  const user = await requireAction('my_figures.view');
  const branch = await currentBranch(user);
  const db = appDb();
  const now = new Date();
  const settings = await getSettings();
  const rules = {
    ...CAPACITY_DEFAULTS,
    bookAgainDays: settings['team.book_again_days'],
    noteHours: settings['team.note_hours'],
  };
  const [mine, average] = await Promise.all([
    personFigures(db, user, user.staff.id, DAYS, now, rules),
    branch ? branchAverage(db, user, branch.id, DAYS, now, rules) : null,
  ]);
  const others = average?.figures ?? null;
  // Health data: the pain line is drawn only for someone who may read it.
  const showPain = can(user.role, 'health.read');

  const lines: Line[] = [
    {
      name: 'Hours worked',
      means: 'Hours of visits you finished.',
      mine: whole(hoursOf(mine.workedMin)),
      branch: others ? whole(hoursOf(others.workedMin)) : null,
    },
    {
      name: 'Clients seen',
      means: 'Different people with a finished visit.',
      mine: whole(mine.clients),
      branch: others ? whole(others.clients) : null,
    },
    {
      name: 'Clients who came',
      means:
        'Visits the client turned up for, out of those and the ones they missed without cancelling.',
      mine: rateText(mine.showUp, rules.fewVisits),
      branch: others ? rateText(others.showUp, rules.fewVisits) : null,
    },
    {
      name: 'Booked again',
      means: `Clients with another visit within ${rules.bookAgainDays} days of their latest finished one.`,
      mine: rateText(mine.bookAgain, rules.fewClients),
      branch: others ? rateText(others.bookAgain, rules.fewClients) : null,
    },
    ...(showPain
      ? [
          {
            name: 'Pain change, 0 to 10',
            means: 'Each client’s first score with you less their latest, on average.',
            mine: painWords(mine, rules),
            branch: others ? painWords(others, rules) : null,
          },
        ]
      : []),
    {
      name: 'Notes on time',
      means: `Notes written within ${rules.noteHours} hours of the visit.`,
      mine: notesWords(mine, rules),
      branch: others ? notesWords(others, rules) : null,
    },
  ];

  return (
    <>
      <PageHead
        title="My figures"
        sub={`Your last ${DAYS} days${branch ? `, beside the ${branch.name} average` : ''}`}
      />
      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>You and the branch</h2>
            <p>
              These are yours to read. There is no ranking, and nobody else’s figures are shown
              here: only the average of everyone at the branch.
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="team-table my-figures">
            <thead>
              <tr>
                <th scope="col">Figure</th>
                <th scope="col">You</th>
                <th scope="col">Branch average</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.name}>
                  <td data-label="Figure">
                    <strong>{line.name}</strong>
                    <span>{line.means}</span>
                  </td>
                  <td data-label="You">
                    <b>{line.mine}</b>
                  </td>
                  <td data-label="Branch average">{line.branch ?? 'Not shown'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {average && !average.figures ? (
          <p className="note">
            The branch average is not shown: with fewer than {rules.fewPeople} physios and coaches
            it would give a colleague’s figures away.
          </p>
        ) : null}
        <p className="note">
          A figure reads “too few” when there are not enough visits yet for it to mean anything.
        </p>
      </section>
    </>
  );
}
