import type { Metadata } from 'next';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { appDb } from '@/db';
import { clockOf, isDay, istDay, longDay } from '@/lib/ist';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { can, requireAction } from '@/modules/access';
import { currentBranch } from '@/modules/org';
import { dayBoard, SHOWN, type Tone } from '@/modules/scheduling';
import { Meter } from '@/ui/charts';
import { Face } from '@/ui/face';
import { Icon } from '@/ui/icon';
import { LiveRefresh } from '@/ui/live-refresh';
import { PageHead } from '@/ui/page-head';
import { BookSheet } from '../_visits/book-sheet';
import { DayNav } from '../_visits/day-nav';
import { VisitRow } from '../_visits/visit-row';
import { VisitSheet } from '../_visits/visit-sheet';

export const metadata: Metadata = { title: 'Calendar' };

const TONE_NAME: Record<Tone, string> = {
  phy: 'Physiotherapy',
  str: 'Strength',
  mas: 'Massage',
  run: 'Running',
};

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction('calendar.view');
  const params = await searchParams;
  const branch = await currentBranch(user);
  if (!branch) {
    return <PageHead title="Calendar" sub="You are not linked to a branch yet. Ask the owner." />;
  }
  const now = new Date();
  const today = istDay(now);
  const asked = one(params.day);
  const day = isDay(asked) ? asked : today;
  const board = await dayBoard(appDb(), user, { branchId: branch.id, day }, now);
  const path = '/calendar';

  const tones = [...new Set(board.people.map((person) => person.tone))];
  const show = tones.find((tone) => tone === one(params.show));
  const people = show ? board.people.filter((person) => person.tone === show) : board.people;
  const canBook = can(user.role, 'visits.book');
  const canStep = can(user.role, 'visits.step');
  const clinician = user.role === 'physio' || user.role === 'coach';

  const from = board.fromHour * 60;
  const span = (board.toHour - board.fromHour) * 60;
  const pos = (minutes: number) => `${((minutes - from) / span) * 100}%`;
  const hours = Array.from(
    { length: board.toHour - board.fromHour },
    (_, index) => board.fromHour + index,
  );
  const nowMin =
    board.nowMin !== null && board.nowMin > from && board.nowMin < from + span
      ? board.nowMin
      : null;
  const visitHref = (id: string) =>
    hrefWith(path, params, { visit: id, book: null, move: null, ask: null });
  const listed = people
    .flatMap((person) => person.visits)
    .sort((a, b) => a.startMin - b.startMin || a.staffName.localeCompare(b.staffName));
  /** Hours booked out of hours worked, whole hours, for the meter under each name. */
  const load = (person: (typeof people)[number]) => {
    const have = person.hours.reduce((sum, window) => sum + window.endMin - window.startMin, 0);
    const used = person.visits
      .filter((visit) => visit.shown !== 'missed')
      .reduce((sum, visit) => sum + visit.endMin - visit.startMin, 0);
    return { have: Math.round(have / 60), used: Math.round(used / 60) };
  };
  const openVisit = one(params.visit);
  const booking = canBook && (one(params.book) !== undefined || one(params.move) !== undefined);

  return (
    <>
      <PageHead
        title="Calendar"
        sub={`${branch.name}, ${longDay(day)}`}
        side={
          <>
            <DayNav path={path} params={params} day={day} today={today} />
            {canBook ? (
              <Link
                className="btn"
                href={hrefWith(path, params, { book: 'new', visit: null, move: null })}
                scroll={false}
              >
                <Icon name="plus" />
                New booking
              </Link>
            ) : null}
          </>
        }
      />
      {tones.length > 1 ? (
        <div className="chips" role="group" aria-label="Show">
          <Link href={hrefWith(path, params, { show: null })} aria-pressed={!show} scroll={false}>
            Everyone <span className="count">{board.people.length}</span>
          </Link>
          {tones.map((tone) => (
            <Link
              key={tone}
              href={hrefWith(path, params, { show: tone })}
              aria-pressed={show === tone}
              scroll={false}
            >
              {TONE_NAME[tone]}{' '}
              <span className="count">
                {board.people.filter((person) => person.tone === tone).length}
              </span>
            </Link>
          ))}
        </div>
      ) : null}

      {people.length === 0 ? (
        <section className="panel note-panel">
          <h2>Nobody is working on this day</h2>
          <p>Choose another day, or set working hours under Team.</p>
        </section>
      ) : (
        <div
          className="cal"
          style={{ '--n': people.length, '--hours': hours.length } as CSSProperties}
        >
          <div className="cal-hours">
            <div className="cal-who" />
            <div className="cal-day">
              {hours.map((hour) =>
                nowMin !== null && Math.abs(hour * 60 - nowMin) < 25 ? null : (
                  <span key={hour} style={{ top: pos(hour * 60) }}>
                    {clockOf(hour * 60).replace(':00', '')}
                  </span>
                ),
              )}
              {nowMin !== null ? <b style={{ top: pos(nowMin) }}>Now</b> : null}
            </div>
          </div>
          {people.map((person) => (
            <div className="cal-col" key={person.id}>
              <div className="cal-who">
                <Face name={person.name} tone={person.tone === 'run' ? undefined : person.tone} />
                <span>
                  <strong>{person.name}</strong>
                  <span>{TONE_NAME[person.tone]}</span>
                  {load(person).have > 0 ? (
                    <div className="cal-load">
                      <Meter
                        value={load(person).used}
                        total={load(person).have}
                        label={`${String(load(person).used)} of ${String(load(person).have)} hours booked`}
                        tone={person.tone}
                      />
                      <em>
                        {load(person).used}/{load(person).have} h
                      </em>
                    </div>
                  ) : null}
                </span>
              </div>
              <div className="cal-day">
                {person.hours.map((window) => (
                  <i
                    key={window.startMin}
                    className="cal-open"
                    style={{
                      top: pos(Math.max(window.startMin, from)),
                      height: `${((Math.min(window.endMin, from + span) - Math.max(window.startMin, from)) / span) * 100}%`,
                    }}
                  />
                ))}
                {nowMin !== null ? <hr style={{ top: pos(nowMin) }} /> : null}
                {person.visits.map((visit) => (
                  <Link
                    key={visit.id}
                    className={`appt ${visit.tone} a-${visit.shown}`}
                    href={visitHref(visit.id)}
                    scroll={false}
                    style={{
                      top: pos(visit.startMin),
                      height: `calc(${((visit.endMin - visit.startMin) / span) * 100}% - 6px)`,
                    }}
                  >
                    <strong>{visit.clientName}</strong>
                    <span>
                      {clockOf(visit.startMin)}
                      {visit.firstVisit ? ', first visit' : ''}
                    </span>
                    {visit.shown === 'booked' ? null : (
                      <span className={`tag t-${visit.shown}`}>{SHOWN[visit.shown]}</span>
                    )}
                  </Link>
                ))}
                {canBook
                  ? person.free.map((minutes) => (
                      <Link
                        key={minutes}
                        className="free"
                        href={hrefWith(path, params, {
                          book: person.id,
                          at: minutes,
                          service: person.serviceId,
                          visit: null,
                          move: null,
                        })}
                        scroll={false}
                        style={{ top: pos(minutes), height: `calc(${(60 / span) * 100}% - 6px)` }}
                        aria-label={`Book ${person.name} at ${clockOf(minutes)}`}
                      >
                        <Icon name="plus" />
                        {clockOf(minutes)}
                      </Link>
                    ))
                  : null}
              </div>
            </div>
          ))}
        </div>
      )}

      <ul className="visits cal-list panel">
        {listed.length === 0 ? (
          <li className="note">Nothing is booked on this day.</li>
        ) : (
          listed.map((visit) => (
            <VisitRow
              key={visit.id}
              visit={visit}
              href={visitHref(visit.id)}
              canStep={canStep && board.isToday && (!clinician || visit.staffId === user.staff.id)}
            />
          ))
        )}
      </ul>

      {openVisit ? <VisitSheet id={openVisit} user={user} path={path} params={params} /> : null}
      {booking && !openVisit ? (
        <BookSheet user={user} branchId={branch.id} path={path} params={params} day={day} />
      ) : null}
      <LiveRefresh branchId={branch.id} version={board.version} />
    </>
  );
}
