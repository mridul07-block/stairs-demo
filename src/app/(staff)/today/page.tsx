import type { Metadata } from 'next';
import Link from 'next/link';
import { appDb } from '@/db';
import { istDay, longDay } from '@/lib/ist';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { can, requireAction } from '@/modules/access';
import { currentBranch } from '@/modules/org';
import { dayBoard, type BoardVisit, type Shown } from '@/modules/scheduling';
import { Icon } from '@/ui/icon';
import { LiveRefresh } from '@/ui/live-refresh';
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

  return (
    <>
      <PageHead
        title="Today"
        sub={`${branch.name}, ${longDay(today)}`}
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
