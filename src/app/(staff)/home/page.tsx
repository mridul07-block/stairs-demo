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
import { currentBranch } from '@/modules/org';
import { dayBoard, SHOWN, type Tone } from '@/modules/scheduling';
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
  whole,
  type StepDay,
} from '@/ui/charts';
import { LiveRefresh } from '@/ui/live-refresh';
import { PageHead } from '@/ui/page-head';
import { SuggestedMove } from '@/ui/suggested-move';

export const metadata: Metadata = { title: 'Home' };

/** The service the fullness bars, the busy hours and the suggestion are about. */
const KIND = 'physio';
const SERVICE = 'physiotherapy';
/** "Where the money comes from" looks back this many days. */
const SPLIT_DAYS = 30;

const AMBER = '#C9772B';
const RUST = '#8E3B2F';

const TONE_NAME: Record<Tone, string> = {
  phy: 'Physiotherapy',
  str: 'Strength',
  mas: 'Massage',
  run: 'Running',
};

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

  // Today.
  const planned = visitsPlanned(figures);
  const dayParts = [
    { name: 'Finished', value: figures.done, color: HUE.ink },
    { name: 'Here now', value: figures.here, color: HUE.phy },
    { name: 'Still to come', value: figures.toCome, color: HUE.grey },
    { name: 'Late, not checked in', value: figures.late, color: AMBER },
    { name: 'Did not come', value: figures.missed, color: RUST },
  ].map((part) => ({ ...part, href: '/calendar' }));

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

  return (
    <>
      {branch && board ? <LiveRefresh branchId={branch.id} version={board.version} /> : null}
      <PageHead title={greeting(now)} sub={`${istLongDate(now)}. All five branches together.`} />

      <div className="row first">
        <ChartPanel
          title="How is today going?"
          note={
            planned === 0
              ? 'No visits are booked today.'
              : `${whole(planned)} visits today, all branches`
          }
          table={[['Visits', 'How many'], ...dayParts.map((part) => [part.name, part.value])]}
        >
          <Ring
            parts={dayParts}
            label="Visits today"
            total={{ value: `${whole(figures.done)} of ${whole(planned)}`, note: 'finished' }}
          />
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
            {riskRows(risk).map((row) => (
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
