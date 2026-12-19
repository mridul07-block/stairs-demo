import type { Metadata } from 'next';
import Link from 'next/link';
import { appDb } from '@/db';
import { istDay, longDay } from '@/lib/ist';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { can, requireAction } from '@/modules/access';
import { currentBranch } from '@/modules/org';
import { dayBoard, SHOWN, type BoardVisit, type Shown, type Tone } from '@/modules/scheduling';
import { ChartPanel, DayStrip, HUE, Ring, ServiceKey } from '@/ui/charts';
import { Icon } from '@/ui/icon';
import { LiveRefresh } from '@/ui/live-refresh';
import { Hero } from '@/ui/hero';
import { PageHead } from '@/ui/page-head';
import { BookSheet } from '../_visits/book-sheet';
import { VisitRow } from '../_visits/visit-row';
import { VisitSheet } from '../_visits/visit-sheet';

export const metadata: Metadata = { title: 'Today' };

const PARTS: { title: string; shown: Shown[]; empty?: string }[] = [
  { title: 'Here now', shown: ['here', 'now'] },
  {
    title: 'Coming next',
    shown: ['late', 'fresh', 'booked'],
    empty: 'Nobody else is booked today.',
  },
  { title: 'Finished', shown: ['done', 'noshow'] },
];

const TONE_NAME: Record<Tone, string> = {
  phy: 'Physiotherapy',
  str: 'Strength',
  mas: 'Massage',
  run: 'Running',
};

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction('today.view');
  const params = await searchParams;
  const branch = await currentBranch(user);
  if (!branch) {
    return <PageHead title="Today" sub="You are not linked to a branch yet. Ask the owner." />;
  }
  const now = new Date();
  const today = istDay(now);
  const board = await dayBoard(appDb(), user, { branchId: branch.id, day: today }, now);
  const path = '/today';
  const visits = board.people
    .flatMap((person) => person.visits)
    .sort((a, b) => a.startMin - b.startMin || a.staffName.localeCompare(b.staffName));
  const canBook = can(user.role, 'visits.book');
  const openVisit = one(params.visit);
  const booking = canBook && (one(params.book) !== undefined || one(params.move) !== undefined);
  const toCollect = visits.filter((visit) => visit.owesPaise > 0 && visit.shown === 'done');

  const part = (title: string, rows: BoardVisit[], empty?: string) =>
    rows.length === 0 && !empty ? null : (
      <section className="panel" key={title}>
        <div className="panel-head">
          <h2>
            {title} <span className="count">{rows.length}</span>
          </h2>
        </div>
        {rows.length === 0 ? (
          <p className="note">{empty}</p>
        ) : (
          <ul className="visits">
            {rows.map((visit) => (
              <VisitRow
                key={visit.id}
                visit={visit}
                href={hrefWith(path, params, {
                  visit: visit.id,
                  book: null,
                  move: null,
                  ask: null,
                })}
                canStep={can(user.role, 'visits.step')}
              />
            ))}
          </ul>
        )}
      </section>
    );

  const count = (...shown: string[]) =>
    visits.filter((visit) => shown.includes(visit.shown)).length;

  const dayParts = [
    { name: 'Finished', value: count('done', 'noshow'), color: HUE.ink },
    { name: 'Here now', value: count('now', 'here'), color: HUE.run },
    { name: 'Still to come', value: count('booked', 'fresh'), color: HUE.grey },
    { name: 'Running late', value: count('late'), color: HUE.mas },
    { name: 'Did not come', value: count('missed'), color: HUE.phy },
  ];
  const strip = board.people.map((person) => ({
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
        href: hrefWith(path, params, { visit: visit.id, book: null, move: null, ask: null }),
      })),
  }));
  const tones = [...new Set(strip.map((row) => row.service))];

  return (
    <>
      <Hero
        eyebrow={`${longDay(today)} · ${branch.name}`}
        title={
          <>
            Today: <em>{count('now', 'here')} in now</em>, {count('booked', 'late', 'fresh')} still
            to come.
          </>
        }
        sub={`${visits.length} visits on the day at ${branch.name}.`}
        stats={[
          { label: 'Visits today', value: String(visits.length), dot: 'ink' },
          { label: 'Here now', value: String(count('now', 'here')), dot: 'run' },
          {
            label: 'Running late',
            value: String(count('late')),
            trend: count('late') > 0 ? 'down' : undefined,
            note: count('late') > 0 ? 'Call them or move the visit' : 'Everyone on time',
            dot: 'mas',
          },
          {
            label: 'Payments to collect',
            value: String(toCollect.length),
            note: toCollect.length > 0 ? 'Finished visits not yet paid' : 'Nothing to collect',
            dot: 'phy',
          },
        ]}
        side={
          canBook ? (
            <Link
              className="btn"
              href={hrefWith(path, params, { book: 'new', visit: null })}
              scroll={false}
            >
              <Icon name="plus" />
              New booking
            </Link>
          ) : null
        }
      />
      {visits.length > 0 ? (
        <div className="row first today-glance">
          <section className="panel day">
            <div className="panel-head">
              <div>
                <h2>The day at {branch.name}</h2>
                <p>One line for each person. Click a visit to open it.</p>
              </div>
              <ServiceKey items={tones.map((tone) => ({ service: tone, name: TONE_NAME[tone] }))} />
            </div>
            <DayStrip
              rows={strip}
              from={board.fromHour}
              to={board.toHour}
              now={typeof board.nowMin === 'number' ? board.nowMin / 60 : undefined}
            />
          </section>
          <ChartPanel
            title="How the day is going"
            note={`${String(visits.length)} visits booked today`}
            table={[['Visits', 'How many'], ...dayParts.map((part) => [part.name, part.value])]}
          >
            <Ring
              label="Visits today"
              parts={dayParts}
              total={{ value: String(count('done', 'noshow')), note: 'finished' }}
            />
          </ChartPanel>
        </div>
      ) : null}
      <div className="stack">
        {toCollect.length > 0 ? part('Finished, payment to collect', toCollect) : null}
        {PARTS.map((item) =>
          part(
            item.title,
            visits.filter(
              (visit) =>
                item.shown.includes(visit.shown) &&
                !(item.title === 'Finished' && toCollect.includes(visit)),
            ),
            item.empty,
          ),
        )}
      </div>
      {openVisit ? <VisitSheet id={openVisit} user={user} path={path} params={params} /> : null}
      {booking && !openVisit ? (
        <BookSheet user={user} branchId={branch.id} path={path} params={params} day={today} />
      ) : null}
      <LiveRefresh branchId={branch.id} version={board.version} />
    </>
  );
}
