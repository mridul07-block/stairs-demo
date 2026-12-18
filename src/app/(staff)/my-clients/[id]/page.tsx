import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound, redirect } from 'next/navigation';
import { z } from 'zod';
import { appDb } from '@/db';
import { clockOf, dateLabel, relativeDay } from '@/lib/ist';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { AccessDeniedError, homePath, requireAction } from '@/modules/access';
import { clientCare, type ClientCare } from '@/modules/care';
import { PageHead } from '@/ui/page-head';
import { Wallet } from '@/ui/wallet';
import { NoteFacts, NoteSheet } from '../../my-day/_parts/note-sheet';
import { FormAnswers, WarningSign } from '../_parts/form-answers';
import { PainLine } from '../_parts/pain-line';
import { PlanLink } from '../_parts/plan-link';

export const metadata: Metadata = { title: 'Client' };

/** How many notes the page lists. The pain line still covers every visit. */
const NOTES_SHOWN = 20;

/**
 * One client, for the physio or coach who sees them: sessions, coming visits, the form answers
 * with the body picture, the pain line, exercises and notes. Anyone else's client is refused the
 * same way as a screen the role may not open.
 */
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireAction('my_clients.view');
  const { id } = await params;
  const query = await searchParams;
  if (!z.uuid().safeParse(id).success) notFound();
  let care: ClientCare | null = null;
  let refused = false;
  try {
    care = await clientCare(appDb(), user, id);
  } catch (error) {
    if (!(error instanceof AccessDeniedError)) throw error;
    refused = true;
  }
  if (refused) redirect(homePath(user.role));
  if (!care) notFound();

  const path = `/my-clients/${id}`;
  const { client, today } = care;
  const noteId = one(query.note);
  const notes = care.notes.slice(0, NOTES_SHOWN);

  return (
    <>
      <PageHead
        title={client.fullName}
        sub={client.need ?? 'No reason for coming has been written down.'}
        side={
          <Link className="btn quiet" href="/my-clients">
            All my clients
          </Link>
        }
      />
      {care.form ? <WarningSign signs={care.form.warningSigns} /> : null}
      <div className="two care">
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Sessions</h2>
            </div>
            <Wallet packages={care.wallet} today={today} />
            <dl className="facts care-facts">
              <dt>Visits done</dt>
              <dd>{care.visitsDone}</dd>
            </dl>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Next visits</h2>
            </div>
            {care.nextVisits.length === 0 ? (
              <p className="note">No visit is booked.</p>
            ) : (
              <ul className="rows">
                {care.nextVisits.map((visit) => (
                  <li key={visit.id}>
                    <strong>
                      {relativeDay(visit.day, today)}, {clockOf(visit.startMin)}
                    </strong>
                    <span>
                      {visit.serviceName} with {visit.staffName}, {visit.branchName}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Exercises</h2>
            </div>
            {care.exercises.length === 0 ? (
              <p className="note">No exercises given yet. Add them in the first-visit note.</p>
            ) : (
              <ul className="moves">
                {care.exercises.map((item) => (
                  <li key={item.id}>
                    <strong>{item.name}</strong>
                    <span>{item.how}</span>
                    <b>{item.dose}</b>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Plan page for the client</h2>
            </div>
            <p className="note plan-what">
              Their own page, with no login: sessions left, next visit, exercises and pain line.
            </p>
            <PlanLink clientId={client.id} />
          </section>
        </div>

        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Form answers</h2>
            </div>
            <FormAnswers form={care.form} today={today} />
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Pain, out of 10</h2>
            </div>
            <PainLine points={care.pain} today={today} />
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>
                Notes <span className="count">{care.notes.length}</span>
              </h2>
            </div>
            {notes.length === 0 ? (
              <p className="note">No notes yet.</p>
            ) : (
              <ul className="notes">
                {notes.map((note) => (
                  <li key={note.id}>
                    <p className="notes-head">
                      <strong>{dateLabel(note.day, today)}</strong>
                      <span>
                        {note.firstVisit ? 'First visit' : note.serviceName}, {note.staffName}
                      </span>
                    </p>
                    <NoteFacts pain={note.pain} body={note.body} />
                    {note.mine ? (
                      <Link
                        className="link"
                        href={hrefWith(path, query, { note: note.appointmentId })}
                        scroll={false}
                      >
                        Change this note
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
            {care.notes.length > notes.length ? (
              <p className="note">
                The newest {notes.length} of {care.notes.length} notes are shown.
              </p>
            ) : null}
          </section>
        </div>
      </div>
      {noteId ? (
        <NoteSheet id={noteId} user={user} closeHref={hrefWith(path, query, { note: null })} />
      ) : null}
    </>
  );
}
