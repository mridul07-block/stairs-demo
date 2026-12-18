import { dateLabel } from '@/lib/ist';
import { areasText, BODY_AREAS, type FormView } from '@/modules/care';
import { BodyPicture } from '@/ui/body-picture';
import { Icon } from '@/ui/icon';

/** The mark a physio must see before anything else: the words say it, not only the colour. */
export function WarningSign({ signs }: { signs: readonly string[] }) {
  if (signs.length === 0) return null;
  return (
    <p className="warn-sign">
      <Icon name="warn" />
      <span>
        <strong>Warning sign:</strong> {signs.join(', ')}
      </span>
    </p>
  );
}

/** The form in two short lines, any warning sign first. */
export function FormBrief({ form }: { form: FormView | null }) {
  if (!form) return <p className="note form-brief">Form not filled in yet.</p>;
  return (
    <div className="form-brief">
      <WarningSign signs={form.warningSigns} />
      <p>{form.lines[0]}</p>
      {form.lines[1] ? <p>{form.lines[1]}</p> : null}
    </div>
  );
}

/** Every answer on the client's short form, with the body picture. */
export function FormAnswers({ form, today }: { form: FormView | null; today: string }) {
  if (!form) return <p className="note">The client has not filled in the short form yet.</p>;
  const { answers } = form;
  return (
    <div className="form-answers">
      <WarningSign signs={form.warningSigns} />
      <dl className="facts">
        <dt>Where</dt>
        <dd>{areasText(answers.areas)}</dd>
        <dt>Pain</dt>
        <dd>{form.pain === null ? 'No score' : `${form.pain} out of 10`}</dd>
        <dt>How long</dt>
        <dd>{answers.since || 'Not answered'}</dd>
        <dt>Worse with</dt>
        <dd>{answers.worse || 'Not answered'}</dd>
        <dt>History</dt>
        <dd>{answers.history || 'Not answered'}</dd>
        <dt>Goal</dt>
        <dd>{answers.goal || 'Not answered'}</dd>
        <dt>Warning signs</dt>
        <dd>{form.warningSigns.length > 0 ? form.warningSigns.join(', ') : 'None ticked'}</dd>
        <dt>Filled in</dt>
        <dd>{dateLabel(form.day, today)}</dd>
      </dl>
      <BodyPicture areas={BODY_AREAS} selected={answers.areas} />
    </div>
  );
}
