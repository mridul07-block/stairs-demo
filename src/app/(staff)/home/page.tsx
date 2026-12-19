import type { Metadata } from 'next';
import Link from 'next/link';
import { appDb } from '@/db';
import { addDays, greeting, istDay, istLongDate, longDay, mondayOf } from '@/lib/ist';
import { requireAction } from '@/modules/access';
import {
  branchFullness,
  branchNeed,
  forecastInputs,
  fullPct,
  hoursOf,
  startDials,
  suggest,
} from '@/modules/capacity';
import {
  busyHours,
  changeWords,
  eveningSummary,
  foldParts,
  heatGrid,
  moneyAtRisk,
  moneyByDay,
  moneyByKind,
  monthMoney,
  OTHER_KEY,
  riskRows,
  todayFigures,
  visitsPlanned,
  WEEKDAYS,
  type MoneyDay,
} from '@/modules/home';
import { branchesFor, currentBranch } from '@/modules/org';
import { dayBoard, SHOWN, type Shown, type Tone } from '@/modules/scheduling';
import { getSettings } from '@/modules/settings';
import {
  ChartPanel,
  DayStrip,
  Fullness,
  Heat,
  hourLabel,
  HUE,
  KIND_HUE,
  lakh,
  Ring,
  rupees,
  ServiceKey,
  Steps,
  Track,
  whole,
  type StepDay,
  type TrackState,
} from '@/ui/charts';
import { Hero } from '@/ui/hero';
import { LiveRefresh } from '@/ui/live-refresh';
import { SuggestedMove } from '@/ui/suggested-move';

export const metadata: Metadata = { title: 'Home' };

/** The service the fullness bars, the busy hours and the suggestion are about. */
const KIND = 'physio';
const SERVICE = 'physiotherapy';
/** "Where the money comes from" looks back this many days. */
const SPLIT_DAYS = 30;

const AMBER = '#B8893A';
const RUST = '#8F2F1C';

const TONE_NAME: Record<Tone, string> = {
  phy: 'Physiotherapy',
  str: 'Strength',
  mas: 'Massage',
  run: 'Running',
};

/** How a visit shows on the track. Cancelled visits are left off. */
const TRACK_STATE: Partial<Record<Shown, TrackState>> = {
  done: 'done',
  noshow: 'done',
  now: 'now',
  here: 'now',
  late: 'late',
  booked: 'come',
  fresh: 'come',
};

/** The swatch for each part of the day, in the order of `dayParts`, as the track draws it. */
const FLOOR_KEY = ['done', 'now', 'come', 'late', 'missed'];

const stepDays = (days: MoneyDay[]): StepDay[] =>
  days.map((day) => ({
    name: longDay(day.day),
    short: String(Number(day.day.slice(8))),
    sum: day.sum,
  }));

export default async function HomePage() {
  const user = await requireAction('home.view');
  const db = appDb();
  const now = new Date();
  const today = istDay(now);
  const monday = mondayOf(today);
  const settings = await getSettings();
  const target = settings['capacity.target_fullness_pct'];
  const branch = await currentBranch(user);
  const branches = await branchesFor(user);

  const [figures, risk, byDay, split, busy, full, forecast, evening, board] = await Promise.all([
    todayFigures(db, user, now),
    moneyAtRisk(db, user, now),
    moneyByDay(db, user, now),
    moneyByKind(db, user, SPLIT_DAYS, now),
    busyHours(db, user, now, KIND),
    branchFullness(db, user, monday, KIND),
    forecastInputs(db, user, now, KIND),
    eveningSummary(db, user, now),
    branch ? dayBoard(db, user, { branchId: branch.id, day: today }, now) : null,
  ]);
  const floors = await Promise.all(
    branches.map((one) => dayBoard(db, user, { branchId: one.id, day: today }, now)),
  );

  // Today.
  const planned = visitsPlanned(figures);
  const dayParts = [
    { name: 'Finished', value: figures.done, color: HUE.ink },
    { name: 'Here now', value: figures.here, color: HUE.phy },
    { name: 'Still to come', value: figures.toCome, color: HUE.grey },
    { name: 'Late', value: figures.late, color: AMBER },
    { name: 'Did not come', value: figures.missed, color: RUST },
  ].map((part) => ({ ...part, href: '/calendar' }));

  const risks = riskRows(risk);
  const atRiskPaise = risks.reduce((sum, row) => sum + (row.amountPaise ?? 0), 0);

  // Money.
  const month = monthMoney(byDay, today);
  const parts = foldParts(split.parts).map((part) => ({
    name: part.name,
    value: part.paise,
    label: lakh(part.paise),
    color: part.key === OTHER_KEY ? HUE.grey : (KIND_HUE[part.key] ?? AMBER),
  }));

  // Hours.
  const grid = heatGrid(busy.cells);
  const dials = startDials(target);
  const advice = suggest(
    forecast.map((one) => branchNeed(one, dials)),
    dials.targetPct,
  );
  const week = `${longDay(monday)} to ${longDay(addDays(monday, 5))}`;
  const spot = (at: { weekday: number; hour: number; pct: number } | null): string | null =>
    at ? `${WEEKDAYS[at.weekday - 1] ?? ''} at ${hourLabel(at.hour)} (${at.pct}%)` : null;
  const fullest = spot(grid.fullest);
  const quietest = spot(grid.quietest);

  // The chosen branch's day.
  const strip = (board?.people ?? []).map((person) => ({
    name: person.name,
    service: person.tone,
    visits: person.visits
      .filter((visit) => visit.shown !== 'missed')
      .map((visit) => ({
        id: visit.id,
        at: visit.startMin / 60,
        hours: (visit.endMin - visit.startMin) / 60,
        client: visit.clientName,
        status: SHOWN[visit.shown],
        done: visit.shown === 'done' || visit.shown === 'noshow',
        href: `/calendar?visit=${visit.id}`,
      })),
  }));
  const tones = [...new Set(strip.map((row) => row.service))];

  // Every branch's day, one lane each, for the track.
  const lanes = branches.map((one, i) => ({
    name: one.name,
    visits: (floors[i]?.people ?? []).flatMap((person) =>
      person.visits.flatMap((visit) => {
        const state = TRACK_STATE[visit.shown];
        return state
          ? [
              {
                id: visit.id,
                at: visit.startMin / 60,
                hours: (visit.endMin - visit.startMin) / 60,
                state,
                label: `${hourLabel(visit.startMin / 60)}, ${visit.clientName}, ${SHOWN[visit.shown].toLowerCase()}`,
              },
            ]
          : [];
      }),
    ),
  }));
  const trackFrom = Math.min(...floors.map((one) => one.fromHour), 8);
  const trackTo = Math.max(...floors.map((one) => one.toHour), 20);
  const nowMin = floors.find((one) => one.nowMin !== null)?.nowMin;
  const busiest = full
    .map((row) => ({ name: row.name, pct: fullPct(row.bookedMin, row.availableMin) }))
    .sort((a, b) => b.pct - a.pct)[0];
  const firstName = user.staff.fullName.split(' ')[0] ?? '';

  return (
    <>
      {branch && board ? <LiveRefresh branchId={branch.id} version={board.version} /> : null}
      <Hero
        eyebrow={`${istLongDate(now)} · All branches`}
        title={
          planned === 0 ? (
            <>
              {greeting(now)}, {firstName}. No visits are booked today.
            </>
          ) : (
            <>
              {greeting(now)}, {firstName}.{' '}
              <em>
                {whole(figures.done)} of {whole(planned)}
              </em>{' '}
              visits done.
            </>
          )
        }
        sub={`${whole(figures.here)} in now, ${whole(figures.toCome)} still to come and ${whole(figures.late)} running late. ${rupees(figures.receivedPaise)} received today.`}
        stats={[
          {
            label: 'Received this month',
            value: lakh(month.nowPaise),
            note: changeWords(month.changePct),
            trend: (month.changePct ?? 0) < 0 ? 'down' : undefined,
            dot: 'phy',
            spark: month.now.map((day) => day.sum),
          },
          {
            label: 'At risk if nobody acts',
            value: lakh(atRiskPaise),
            note: 'Packages ending, gone quiet, fees owed',
            dot: 'mas',
            href: '/packages',
          },
          {
            label: 'New enquiries today',
            value: whole(figures.newLeads),
            note: 'Answer them on Leads',
            dot: 'str',
            href: '/leads',
          },
          ...(busiest
            ? [
                {
                  label: 'Busiest branch this week',
                  value: String(busiest.pct),
                  unit: '%',
                  note: `${busiest.name}, ${SERVICE} hours booked`,
                  trend: busiest.pct > target ? ('up' as const) : undefined,
                  dot: 'run' as const,
                  href: '/team',
                },
              ]
            : []),
        ]}
      />

      <div className="row first floor">
        <ChartPanel
          title="The floor today"
          note={
            planned === 0
              ? 'No visits are booked today.'
              : `One lane for each branch, one bar for each of the ${whole(planned)} visits`
          }
          side={
            <Link className="link" href="/calendar">
              Open the calendar
            </Link>
          }
          table={[['Visits', 'How many'], ...dayParts.map((part) => [part.name, part.value])]}
        >
          <Track
            lanes={lanes}
            from={trackFrom}
            to={trackTo}
            now={typeof nowMin === 'number' ? nowMin / 60 : undefined}
          />
          <ul className="floor-key">
            {dayParts.map((part, i) => (
              <li key={part.name}>
                <i className={FLOOR_KEY[i]} />
                <b>{whole(part.value)}</b> {part.name.toLowerCase()}
              </li>
            ))}
          </ul>
          <p className="say">
            <strong>{rupees(figures.receivedPaise)}</strong> received today.{' '}
            <strong>{whole(figures.newLeads)}</strong> new{' '}
            {figures.newLeads === 1 ? 'enquiry' : 'enquiries'}.
            {figures.cancelled > 0
              ? ` ${whole(figures.cancelled)} ${figures.cancelled === 1 ? 'visit was' : 'visits were'} cancelled and ${figures.cancelled === 1 ? 'is' : 'are'} not counted.`
              : null}
          </p>
        </ChartPanel>

        <section className="panel">
          <div className="panel-head">
            <div>
              <h2>Needs your attention</h2>
              <p>Money that may be lost if nobody acts</p>
            </div>
          </div>
          <ul className="risks">
            {risks.map((row) => (
              <li key={row.key}>
                <span className="who">
                  <strong>{row.title}</strong>
                  <span>{row.why}</span>
                </span>
                <b className="money">
                  {row.amountPaise === null ? '' : rupees(Math.round(row.amountPaise / 100) * 100)}
                </b>
                {row.action ? (
                  <Link className="btn small" href={row.action.href}>
                    {row.action.label}
                  </Link>
                ) : (
                  <span />
                )}
              </li>
            ))}
          </ul>
        </section>
      </div>

      <div className="row money">
        <ChartPanel
          title="Are we earning more than last month?"
          note={`${lakh(month.nowPaise)} received so far this month. ${changeWords(month.changePct)}.`}
          table={[
            ['Day of the month', 'This month so far', 'Last month by then'],
            ...month.now.map((day, index) => [
              String(Number(day.day.slice(8))),
              rupees(day.sum),
              month.before[index] ? rupees(month.before[index].sum) : '',
            ]),
          ]}
        >
          <Steps
            days={stepDays(month.now)}
            before={stepDays(month.before)}
            label={`Money received this month: ${lakh(month.nowPaise)}`}
            nowName="This month"
            beforeName="Last month"
          />
        </ChartPanel>

        <ChartPanel
          title="Where does the money come from?"
          note={`Last ${SPLIT_DAYS} days. A package's money is shared between the services in it.`}
          table={[
            ['Service', 'Received', 'Share'],
            ...parts.map((part) => [
              part.name,
              rupees(part.value),
              `${split.totalPaise > 0 ? Math.round((part.value / split.totalPaise) * 100) : 0}%`,
            ]),
          ]}
        >
          {parts.length === 0 ? (
            <p className="note">Nothing was received in these days.</p>
          ) : (
            <Ring
              parts={parts}
              label="Money received by service"
              total={{ value: lakh(split.totalPaise), note: 'in total' }}
              inner={0}
            />
          )}
        </ChartPanel>
      </div>

      <div className="row even">
        <ChartPanel
          title="How full is each branch this week?"
          note={`Hours of ${SERVICE} booked, ${week}`}
          side={
            <Link className="btn small" href="/team">
              See the team
            </Link>
          }
          table={[
            ['Branch', 'Hours booked', 'Hours available', 'How full'],
            ...full.map((row) => [
              row.name,
              whole(hoursOf(row.bookedMin)),
              whole(hoursOf(row.availableMin)),
              `${fullPct(row.bookedMin, row.availableMin)}%`,
            ]),
          ]}
        >
          {full.length === 0 ? (
            <p className="note">Nobody is on the roster for {SERVICE} yet.</p>
          ) : (
            <Fullness
              rows={full.map((row) => ({
                name: row.name,
                used: hoursOf(row.bookedMin),
                have: hoursOf(row.availableMin),
              }))}
              mark={target}
              highAbove={target + 5}
            />
          )}
          <h3 className="home-sub">Suggested move</h3>
          <SuggestedMove advice={advice} targetPct={dials.targetPct} />
        </ChartPanel>

        <ChartPanel
          title="Which hours are full?"
          note={
            grid.hours.length === 0
              ? `No ${SERVICE} hours on the roster in the last ${busy.weeks} weeks.`
              : `${SERVICE[0]?.toUpperCase() ?? ''}${SERVICE.slice(1)} hours booked out of hours on the roster, all branches, last ${busy.weeks} weeks`
          }
          table={[
            ['Day', ...grid.hours.map((hour) => hourLabel(hour))],
            ...WEEKDAYS.map((day, y) => [
              day,
              ...grid.hours.map((_, x) => {
                const value = grid.values[y]?.[x];
                return value === undefined ? '' : `${value}%`;
              }),
            ]),
          ]}
        >
          {grid.hours.length === 0 ? null : (
            <>
              <Heat
                rows={[...WEEKDAYS]}
                cols={grid.hours.map((hour) => hourLabel(hour))}
                values={grid.values}
              />
              {fullest && quietest ? (
                <p className="say">
                  Fullest: <strong>{fullest}</strong>. Quietest: <strong>{quietest}</strong>. Quiet
                  hours are where an offer or an ad can fill the room without adding people.
                </p>
              ) : null}
            </>
          )}
        </ChartPanel>
      </div>

      {branch && strip.length > 0 ? (
        <section className="panel day">
          <div className="panel-head">
            <div>
              <h2>{branch.name} today</h2>
              <p>Click a name to open the visit. Finished visits are white.</p>
            </div>
            <ServiceKey items={tones.map((tone) => ({ service: tone, name: TONE_NAME[tone] }))} />
          </div>
          <DayStrip
            rows={strip}
            from={board?.fromHour}
            to={board?.toHour}
            now={typeof board?.nowMin === 'number' ? board.nowMin / 60 : undefined}
          />
        </section>
      ) : null}

      <section className="panel home-evening">
        <div className="panel-head">
          <div>
            <h2>Tonight’s WhatsApp summary</h2>
            <p>
              Sent to the owner at {hourLabel(settings['messages.summary_hour'])} each day. This is
              how it would read if it went now.
            </p>
          </div>
          <Link className="btn quiet" href="/whatsapp?as=SIM.owner">
            Try it on the test phone
          </Link>
        </div>
        <p className="home-message">{evening.text}</p>
      </section>
    </>
  );
}
