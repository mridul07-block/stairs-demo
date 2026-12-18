'use client';

import { useId, useState } from 'react';
import { dateLabel } from '@/lib/ist';
import type { ForecastBranch } from '@/modules/capacity';
// eslint-disable-next-line no-restricted-imports -- The sliders must answer at once, so this maths runs in the browser. rules.ts is a plain file with no server code in it; the module's index also exports database reads, which a browser file cannot load.
import { aimWords, branchNeed, hoursOf, hoursText, suggest } from '@/modules/capacity/rules';
import { ChartPanel, Columns, whole } from '@/ui/charts';

const LEADS_LOW = -50;
const LEADS_HIGH = 100;
const TARGET_LOW = 50;
const TARGET_HIGH = 100;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);

/** "21 Dec, 28 Dec and 4 Jan". */
function listOf(names: string[]): string {
  if (names.length <= 1) return names.join('');
  return `${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}`;
}

/**
 * The next four weeks: two sliders, the hours the chosen branch needs each week against the
 * hours it has, one suggestion, and every branch in a table. The server sends the facts; the
 * sums are done here, so moving a slider answers at once.
 */
export function Forecast({
  branches,
  currentId,
  target,
  service,
}: {
  /** Only the branches this person may see. */
  branches: ForecastBranch[];
  /** The branch chosen in the top bar. */
  currentId: string;
  /** How full a branch should be, from Settings. */
  target: number;
  /** The service the hours are for, in lower case: "physiotherapy". */
  service: string;
}) {
  const start = clamp(target, TARGET_LOW, TARGET_HIGH);
  const [targetPct, setTargetPct] = useState(start);
  const [leadsChangePct, setLeadsChangePct] = useState(0);
  const targetId = useId();
  const leadsId = useId();

  if (branches.length === 0) {
    return (
      <section className="panel">
        <div className="panel-head">
          <h2>Next 4 weeks</h2>
        </div>
        <p className="note">
          Nobody is on the roster for {service} here yet, so there is nothing to forecast.
        </p>
      </section>
    );
  }

  const dials = { targetPct, leadsChangePct };
  const needs = branches.map((branch) => branchNeed(branch, dials));
  const shown = needs.find((need) => need.branchId === currentId) ?? needs[0];
  const advice = suggest(needs, targetPct);
  const changed = targetPct !== start || leadsChangePct !== 0;

  const leadsLately = branches.reduce((sum, branch) => sum + branch.leadsPerWeek, 0);
  const leadsThen = whole(leadsLately * (1 + leadsChangePct / 100));
  const leadsWords =
    leadsChangePct === 0
      ? `Same as lately, about ${leadsThen} a week`
      : `${Math.abs(leadsChangePct)}% ${leadsChangePct > 0 ? 'more' : 'fewer'} than lately, about ${leadsThen} a week`;

  const weeks = shown?.weeks ?? [];
  const first = weeks[0];
  const last = weeks.at(-1);
  const steady = weeks.every((week) => week.availableMin === first?.availableMin);
  const haveMin = shown?.availableMin ?? 0;
  const aimMin = haveMin * (targetPct / 100);
  const over = weeks.filter((week) => week.neededMin > week.availableMin * (targetPct / 100));

  return (
    <>
      <section className="panel dials">
        <div className="panel-head">
          <div>
            <h2>Next 4 weeks: try a change</h2>
            <p>
              {first && last
                ? `Hours of ${service} from ${dateLabel(first.monday)} to ${dateLabel(last.monday)}, week by week. `
                : null}
              Move a slider and the figures below answer.
            </p>
          </div>
          {changed ? (
            <button
              type="button"
              className="btn small"
              onClick={() => {
                setTargetPct(start);
                setLeadsChangePct(0);
              }}
            >
              Put back
            </button>
          ) : null}
        </div>
        <div className="dial-row">
          <div className="dial">
            <div className="dial-name">
              <label htmlFor={targetId}>How full we aim to be</label>
              <output htmlFor={targetId}>{targetPct}%</output>
            </div>
            <input
              id={targetId}
              type="range"
              min={TARGET_LOW}
              max={TARGET_HIGH}
              step={1}
              value={targetPct}
              aria-valuetext={`${targetPct}% full`}
              onChange={(event) => {
                setTargetPct(Number(event.target.value));
              }}
            />
            <div className="dial-ends" aria-hidden="true">
              <span>{TARGET_LOW}%</span>
              <span>{TARGET_HIGH}%</span>
            </div>
          </div>
          <div className="dial">
            <div className="dial-name">
              <label htmlFor={leadsId}>New leads each week</label>
              <output htmlFor={leadsId}>{leadsWords}</output>
            </div>
            <input
              id={leadsId}
              type="range"
              min={LEADS_LOW}
              max={LEADS_HIGH}
              step={5}
              value={leadsChangePct}
              aria-valuetext={leadsWords}
              onChange={(event) => {
                setLeadsChangePct(Number(event.target.value));
              }}
            />
            <div className="dial-ends" aria-hidden="true">
              <span>Half as many</span>
              <span>Twice as many</span>
            </div>
          </div>
        </div>
      </section>

      <div className="row even">
        {shown ? (
          <ChartPanel
            title={`Does ${shown.name} have enough ${service} hours?`}
            note="Hours needed each week, against the hours on the roster"
            table={[
              [
                'Week starting',
                'Booked so far',
                'Still expected, as in a usual week',
                'From the change in leads',
                'Hours needed',
                'Hours we have',
              ],
              ...weeks.map((week) => [
                dateLabel(week.monday),
                whole(hoursOf(week.bookedMin)),
                whole(hoursOf(week.fillMin)),
                whole(hoursOf(week.leadsMin)),
                whole(hoursOf(week.neededMin)),
                whole(hoursOf(week.availableMin)),
              ]),
            ]}
          >
            <Columns
              items={weeks.map((week) => ({
                name: dateLabel(week.monday),
                value: hoursOf(week.neededMin),
                tone:
                  week.neededMin > week.availableMin * (targetPct / 100)
                    ? ('high' as const)
                    : undefined,
                tip: {
                  main: `${whole(hoursOf(week.neededMin))} of ${hoursText(week.availableMin)} needed`,
                  note: `Week of ${dateLabel(week.monday)}: ${hoursText(week.bookedMin)} booked so far`,
                },
              }))}
              limit={{
                value: hoursOf(haveMin),
                name: `${steady ? 'All' : 'About'} ${hoursText(haveMin)} we have`,
              }}
            />
            <p className="note">
              {over.length === 0
                ? `No week is above the ${targetPct}% aim, which is ${hoursText(aimMin)} a week.`
                : `Above the ${targetPct}% aim of ${hoursText(aimMin)} a week: ${listOf(
                    over.map((week) => dateLabel(week.monday)),
                  )}.`}
            </p>
          </ChartPanel>
        ) : null}

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Suggested move</h2>
              <p>
                {branches.length === 1
                  ? 'From an average week in the next four'
                  : `From an average week in the next four, across ${branches.length} branches`}
              </p>
            </div>
          </div>
          <div className="advice" aria-live="polite">
            <p>
              <strong>{advice.say}</strong> {advice.why}
            </p>
          </div>
          {advice.working.length > 0 ? (
            <details className="working">
              <summary>Show the working</summary>
              <ul>
                {advice.working.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
              <p className="note">
                Hours needed are what is already booked, plus what usually still gets booked in a
                week, plus the clients a change in leads would bring. People needed are hours needed
                ÷ (one person’s hours × {targetPct}%).
              </p>
            </details>
          ) : null}
        </section>
      </div>

      <section className="panel">
        <div className="panel-head">
          <div>
            <h2>Hours and people, an average week in the next four</h2>
            <p>
              At {targetPct}% full
              {leadsChangePct === 0
                ? ''
                : `, with ${Math.abs(leadsChangePct)}% ${leadsChangePct > 0 ? 'more' : 'fewer'} leads`}
            </p>
          </div>
        </div>
        <div className="table-wrap">
          <table className="team-table">
            <thead>
              <tr>
                <th scope="col">Branch</th>
                <th scope="col">Hours needed</th>
                <th scope="col">Hours we have</th>
                <th scope="col">How full that is</th>
                <th scope="col">People needed</th>
                <th scope="col">People now</th>
              </tr>
            </thead>
            <tbody>
              {needs.map((need) => {
                const gap = need.staffNeeded - need.people;
                return (
                  <tr key={need.branchId}>
                    <td data-label="Branch">
                      <strong>{need.name}</strong>
                    </td>
                    <td data-label="Hours needed">{whole(hoursOf(need.neededMin))}</td>
                    <td data-label="Hours we have">{whole(hoursOf(need.availableMin))}</td>
                    <td data-label="How full that is">
                      {need.fullPct}%<span>{aimWords(need.fullPct, targetPct)}</span>
                    </td>
                    <td data-label="People needed">
                      {need.staffNeeded.toFixed(1)}
                      <span>
                        {gap >= 0.5
                          ? `${gap.toFixed(1)} short`
                          : gap <= -0.5
                            ? `${(-gap).toFixed(1)} to spare`
                            : 'about right'}
                      </span>
                    </td>
                    <td data-label="People now">{need.people}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
