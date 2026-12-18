import Link from 'next/link';
import { clockOf } from '@/lib/ist';
import { SHOWN, type Shown, type Step } from '@/modules/scheduling';
import { stepVisitAction } from '@/modules/scheduling/actions';
import type { DayVisit } from '@/modules/care';
import { ActButton } from '@/ui/act';
import { Face } from '@/ui/face';
import { Icon } from '@/ui/icon';
import { FormBrief } from '../../my-clients/_parts/form-answers';

/** The one next thing the person giving the session does with it. */
function nextStep(shown: Shown): { step: Step; label: string } | null {
  if (shown === 'booked' || shown === 'fresh' || shown === 'late' || shown === 'here') {
    return { step: 'start', label: 'Start' };
  }
  if (shown === 'now') return { step: 'finish', label: 'Finish' };
  return null;
}

function sessionsText(visit: DayVisit): string {
  if (visit.left === null) return 'no package';
  const count = `${visit.left} ${visit.left === 1 ? 'session' : 'sessions'} left`;
  return visit.shown === 'done' || visit.shown === 'noshow' ? count : `${count} after this one`;
}

/** One of today's visits on "My day": who, what, the form in brief, and what to do next. */
export function DayRow({ visit, noteHref }: { visit: DayVisit; noteHref: string }) {
  const next = nextStep(visit.shown);
  const what = visit.firstVisit
    ? `First visit, ${visit.serviceName.toLowerCase()}`
    : visit.serviceName;
  return (
    <li className="myvisit">
      <div className="myvisit-top">
        <span className="when">{clockOf(visit.startMin)}</span>
        <Face name={visit.clientName} tone={visit.tone === 'run' ? undefined : visit.tone} />
        <span className="who">
          <Link className="myvisit-name" href={`/my-clients/${visit.clientId}`}>
            {visit.clientName}
          </Link>
          <span>
            {what}, {sessionsText(visit)}
          </span>
        </span>
        <span className={`tag t-${visit.shown}`}>{SHOWN[visit.shown]}</span>
      </div>
      <FormBrief form={visit.form} />
      {next || visit.takesNote ? (
        <div className="actions">
          {next ? (
            <ActButton
              className={next.step === 'finish' ? 'btn' : 'btn small'}
              action={stepVisitAction.bind(null, visit.id, next.step)}
              label={`${next.label} ${visit.clientName}`}
            >
              {next.label}
            </ActButton>
          ) : null}
          {visit.takesNote ? (
            <Link className="btn small" href={noteHref} scroll={false}>
              <Icon name="note" />
              {visit.hasNote ? 'Open note' : 'Write note'}
            </Link>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
