import { Fragment } from 'react';
import { z } from 'zod';
import { appDb } from '@/db';
import { clockOf, dateLabel, istDay, relativeDay } from '@/lib/ist';
import { AccessDeniedError, type CurrentUser } from '@/modules/access';
import { noteSheet, type NoteBody, type NoteSheetData } from '@/modules/care';
import { Sheet } from '@/ui/sheet';
import { FormBrief } from '../../my-clients/_parts/form-answers';
import { NoteForm } from './note-form';

const LABELS: [keyof NoteBody, string][] = [
  ['movement', 'Movement'],
  ['strength', 'Strength'],
  ['finding', 'Finding'],
  ['plan', 'Plan'],
  ['suggestedPackage', 'Suggested package'],
  ['done', 'What was done'],
  ['next', 'Next visit'],
];

/** A note's fields as a list, for reading. */
export function NoteFacts({ pain, body }: { pain: number | null; body: NoteBody }) {
  return (
    <dl className="facts">
      {pain !== null ? (
        <>
          <dt>Pain</dt>
          <dd>{pain} out of 10</dd>
        </>
      ) : null}
      {LABELS.map(([key, label]) =>
        body[key] ? (
          <Fragment key={key}>
            <dt>{label}</dt>
            <dd>{body[key]}</dd>
          </Fragment>
        ) : null,
      )}
    </dl>
  );
}

/**
 * The side panel for one visit's note (?note=<visit id>). The form summary and any warning sign
 * come first, then the note form: the first-visit one or the short later one.
 */
export async function NoteSheet({
  id,
  user,
  closeHref,
}: {
  id: string;
  user: CurrentUser;
  closeHref: string;
}) {
  let data: NoteSheetData | null = null;
  let refused = false;
  if (z.uuid().safeParse(id).success) {
    try {
      data = await noteSheet(appDb(), user, id);
    } catch (error) {
      if (!(error instanceof AccessDeniedError)) throw error;
      refused = true;
    }
  }
  if (!data) {
    return (
      <Sheet title="Session note" closeHref={closeHref}>
        <p className="note">
          {refused
            ? 'This visit is with someone else, so its note is not yours to open.'
            : 'This visit could not be found. It may have been changed.'}
        </p>
      </Sheet>
    );
  }
  const { visit } = data;
  const today = istDay(new Date());
  return (
    <Sheet title={`Note for ${visit.clientName}`} closeHref={closeHref}>
      <p className="label">
        {data.kind === 'first'
          ? `First visit, ${visit.serviceName.toLowerCase()}`
          : visit.serviceName}
        . {relativeDay(visit.day, today)} at {clockOf(visit.startMin)}.
      </p>
      <FormBrief form={data.form} />
      {data.canWrite ? (
        <NoteForm
          key={visit.id}
          appointmentId={visit.id}
          kind={data.kind}
          note={data.note}
          same={data.same}
          exercises={data.exercises}
          packageTypes={data.packageTypes}
          given={data.given}
          canFinish={data.canFinish}
          done={closeHref}
        />
      ) : data.note ? (
        <NoteFacts pain={data.note.pain} body={data.note.body} />
      ) : (
        <p className="note">
          {visit.status === 'cancelled' || visit.status === 'no_show'
            ? 'This visit did not happen, so it has no note.'
            : `No note yet. It can be written from ${dateLabel(visit.day, today)}, the day of the visit.`}
        </p>
      )}
    </Sheet>
  );
}
