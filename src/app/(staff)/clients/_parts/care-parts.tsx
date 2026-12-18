import { appDb } from '@/db';
import { dateLabel } from '@/lib/ist';
import { AccessDeniedError, can, type CurrentUser } from '@/modules/access';
import { clientCare, type ClientCare } from '@/modules/care';
import { NoteFacts } from '../../my-day/_parts/note-sheet';
import { FormAnswers, WarningSign } from '../../my-clients/_parts/form-answers';
import { PainLine } from '../../my-clients/_parts/pain-line';

/** How many notes the client page lists. */
const NOTES_SHOWN = 5;

/**
 * The health side of a client's page: form answers, pain line, exercises and notes, to read only.
 * Shown to the owner and the branch manager. The front desk gets nothing here: this component
 * renders nothing for a role without `health.read`, and the read itself checks again.
 */
export async function CareParts({ user, clientId }: { user: CurrentUser; clientId: string }) {
  if (!can(user.role, 'health.read')) return null;
  let care: ClientCare | null = null;
  try {
    care = await clientCare(appDb(), user, clientId);
  } catch (error) {
    if (!(error instanceof AccessDeniedError)) throw error;
  }
  if (!care) return null;
  const { today } = care;
  const notes = care.notes.slice(0, NOTES_SHOWN);
  if (!care.form && care.notes.length === 0 && care.exercises.length === 0) return null;

  return (
    <>
      <h2 className="care-title">Care</h2>
      {care.form ? <WarningSign signs={care.form.warningSigns} /> : null}
      <div className="two care">
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Form answers</h2>
            </div>
            <FormAnswers form={care.form} today={today} />
          </section>
        </div>
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Pain, out of 10</h2>
            </div>
            <PainLine points={care.pain} today={today} />
          </section>
          {care.exercises.length > 0 ? (
            <section className="panel">
              <div className="panel-head">
                <h2>Exercises</h2>
              </div>
              <ul className="moves">
                {care.exercises.map((item) => (
                  <li key={item.id}>
                    <strong>{item.name}</strong>
                    <span>{item.how}</span>
                    <b>{item.dose}</b>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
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
    </>
  );
}
