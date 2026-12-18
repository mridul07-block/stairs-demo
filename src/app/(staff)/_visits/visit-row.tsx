import Link from 'next/link';
import { clockOf } from '@/lib/ist';
import { rupees } from '@/lib/money';
import { nextStep, SHOWN, type BoardVisit } from '@/modules/scheduling';
import { stepVisitAction } from '@/modules/scheduling/actions';
import { ActButton } from '@/ui/act';
import { Face } from '@/ui/face';

/** One visit in a list: time, who, what, its state, and the one next thing to do with it. */
export function VisitRow({
  visit,
  href,
  canStep,
  withStaff = true,
}: {
  visit: BoardVisit;
  /** Opens the visit's side panel. */
  href: string;
  canStep: boolean;
  /** Leave the staff name out on a person's own list. */
  withStaff?: boolean;
}) {
  const next = canStep ? nextStep(visit.shown) : null;
  const what = visit.firstVisit ? 'First visit' : visit.serviceName;
  const extra =
    visit.owesPaise > 0
      ? `${rupees(visit.owesPaise)} to collect`
      : visit.left !== null && visit.left <= 2 && visit.shown !== 'done'
        ? visit.left === 0
          ? 'last session in the package'
          : `${visit.left} left after this`
        : '';
  return (
    <li className="visit">
      <Link className="visit-main" href={href} scroll={false}>
        <span className="when">{clockOf(visit.startMin)}</span>
        <Face name={visit.clientName} tone={visit.tone === 'run' ? undefined : visit.tone} />
        <span className="who">
          <strong>{visit.clientName}</strong>
          <span>
            {what}
            {withStaff ? ` with ${visit.staffName}` : ''}
            {extra ? `, ${extra}` : ''}
          </span>
        </span>
        <span className={`tag t-${visit.shown}`}>{SHOWN[visit.shown]}</span>
      </Link>
      {next ? (
        <ActButton
          className="btn small"
          action={stepVisitAction.bind(null, visit.id, next.step)}
          label={`${next.label} ${visit.clientName}`}
        >
          {next.label}
        </ActButton>
      ) : (
        <span className="btn-gap" />
      )}
    </li>
  );
}
