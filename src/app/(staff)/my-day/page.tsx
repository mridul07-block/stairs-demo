import type { Metadata } from 'next';
import { appDb } from '@/db';
import { longDay } from '@/lib/ist';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { requireAction } from '@/modules/access';
import { myDay } from '@/modules/care';
import { currentBranch } from '@/modules/org';
import { liveVersion } from '@/modules/scheduling';
import { LiveRefresh } from '@/ui/live-refresh';
import { PageHead } from '@/ui/page-head';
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
  const count = `${visits.length} ${visits.length === 1 ? 'visit' : 'visits'}`;

  return (
    <>
      <PageHead
        title="My day"
        sub={`${longDay(day)}. ${count}, ${open} still to do${
          flagged > 0 ? `, ${flagged} with a warning sign` : ''
        }.`}
      />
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
