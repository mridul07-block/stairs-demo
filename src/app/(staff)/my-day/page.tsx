import type { Metadata } from 'next';
import { appDb } from '@/db';
import { clockOf, longDay } from '@/lib/ist';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { requireAction } from '@/modules/access';
import { myDay } from '@/modules/care';
import { currentBranch } from '@/modules/org';
import { liveVersion } from '@/modules/scheduling';
import { ChartPanel, Columns, HUE, Ring } from '@/ui/charts';
import { LiveRefresh } from '@/ui/live-refresh';
import { Hero } from '@/ui/hero';
import { DayRow } from './_parts/day-row';
import { NoteSheet } from './_parts/note-sheet';

export const metadata: Metadata = { title: 'My day' };

/**
 * A physio's or coach's own visits today, in time order. Each shows the client's short form in
 * two lines, with any warning sign first, and the next thing to do: start, finish, write the note.
 */
export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction('my_day.view');
  const params = await searchParams;
  const path = '/my-day';
  const now = new Date();
  const { day, visits } = await myDay(appDb(), user, now);
  const branch = await currentBranch(user);
  const version = branch ? await liveVersion(appDb(), branch.id) : 0;
  const flagged = visits.filter((visit) => (visit.form?.warningSigns.length ?? 0) > 0).length;
  const open = visits.filter((visit) => visit.shown !== 'done' && visit.shown !== 'noshow').length;
  const noteId = one(params.note);
  const inState = (...shown: string[]) =>
    visits.filter((visit) => shown.includes(visit.shown)).length;
  const dayParts = [
    { name: 'Finished', value: inState('done', 'noshow'), color: HUE.ink },
    { name: 'In session', value: inState('now'), color: HUE.run },
    { name: 'Still to come', value: inState('booked', 'fresh', 'here', 'late'), color: HUE.grey },
    { name: 'Did not come', value: inState('missed'), color: HUE.phy },
  ];
  const notesDue = visits.filter(
    (visit) => visit.takesNote && !visit.hasNote && visit.shown === 'done',
  ).length;
  const pains = visits.flatMap((visit) =>
    visit.form?.pain === null || visit.form?.pain === undefined
      ? []
      : [{ visit, pain: visit.form.pain, name: visit.clientName.split(' ')[0] ?? '' }],
  );
  const count = `${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}`;

  return (
    <>
      <Hero
        eyebrow={longDay(day)}
        title={
          visits.length === 0 ? (
            <>You have no visits today.</>
          ) : (
            <>
              My day: <em>{open} still to do</em> of {visits.length}.
            </>
          )
        }
        sub={`${count}, ${open} still to do${flagged > 0 ? `, ${flagged} with a warning sign` : ''}.`}
        stats={[
          { label: 'Visits today', value: String(visits.length), dot: 'ink' },
          { label: 'Still to do', value: String(open), dot: 'phy' },
          { label: 'Finished', value: String(visits.length - open), dot: 'run' },
          {
            label: 'Warning signs',
            value: String(flagged),
            note: flagged > 0 ? 'Read the form before you start' : 'None today',
            trend: flagged > 0 ? 'down' : undefined,
            dot: 'mas',
          },
        ]}
      />
      {visits.length > 0 ? (
        <div className="row even">
          <ChartPanel
            title="How my day is going"
            note={
              notesDue > 0
                ? `${String(notesDue)} ${notesDue === 1 ? 'note' : 'notes'} still to write`
                : 'Every finished visit has its note'
            }
            table={[['Visits', 'How many'], ...dayParts.map((part) => [part.name, part.value])]}
          >
            <Ring
              label="My visits today"
              parts={dayParts}
              total={{
                value: `${String(visits.length - open)}/${String(visits.length)}`,
                note: 'done',
              }}
            />
          </ChartPanel>
          <ChartPanel
            title="How much pain are they in?"
            note="Pain out of 10 on each client's latest form, in the order they come. 7 or more is marked."
            table={[
              ['Time', 'Client', 'Pain out of 10'],
              ...pains.map((one) => [clockOf(one.visit.startMin), one.visit.clientName, one.pain]),
            ]}
          >
            {pains.length === 0 ? (
              <p className="note">No client today has filled in a form with a pain score.</p>
            ) : (
              <Columns
                items={pains.map((one) => ({
                  name: one.name,
                  value: one.pain,
                  tone: one.pain >= 7 ? ('high' as const) : undefined,
                  tip: {
                    main: `${String(one.pain)} out of 10`,
                    note: `${one.visit.clientName}, ${clockOf(one.visit.startMin)}`,
                  },
                }))}
                max={10}
              />
            )}
          </ChartPanel>
        </div>
      ) : null}
      <section className="panel">
        <div className="panel-head">
          <h2>
            Today <span className="count">{visits.length}</span>
          </h2>
        </div>
        {visits.length === 0 ? (
          <p className="note">You have no visits today.</p>
        ) : (
          <ul className="myday">
            {visits.map((visit) => (
              <DayRow
                key={visit.id}
                visit={visit}
                noteHref={hrefWith(path, params, { note: visit.id })}
              />
            ))}
          </ul>
        )}
      </section>
      {noteId ? (
        <NoteSheet id={noteId} user={user} closeHref={hrefWith(path, params, { note: null })} />
      ) : null}
      {branch ? <LiveRefresh branchId={branch.id} version={version} /> : null}
    </>
  );
}
