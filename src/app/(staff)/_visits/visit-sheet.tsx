import Link from 'next/link';
import { appDb } from '@/db';
import { clockOf, istDay, longDay } from '@/lib/ist';
import { rupees } from '@/lib/money';
import { hrefWith, type SearchParams } from '@/lib/params';
import { AccessDeniedError, can, type CurrentUser } from '@/modules/access';
import { assertCares, intakeStatus } from '@/modules/care';
import { walletOf } from '@/modules/packages';
import { cancelVisitAction, stepVisitAction } from '@/modules/scheduling/actions';
import { nextStep, SHOWN, visitDetail } from '@/modules/scheduling';
import { ActButton } from '@/ui/act';
import { Icon } from '@/ui/icon';
import { Sheet } from '@/ui/sheet';
import { Wallet } from '@/ui/wallet';
import { FormLink } from './form-link';
import { PayForm } from './pay-form';

/**
 * The side panel for one visit: what it is, the next step, moving or cancelling it (with the
 * cost said first), what is owed, and the client's sessions.
 */
export async function VisitSheet({
  id,
  user,
  path,
  params,
}: {
  id: string;
  user: CurrentUser;
  path: string;
  params: SearchParams;
}) {
  const visit = await visitDetail(appDb(), user, id);
  const closeHref = hrefWith(path, params, { visit: null, ask: null });
  if (!visit) {
    return (
      <Sheet title="Visit" closeHref={closeHref}>
        <p className="note">This visit could not be found. It may have been changed.</p>
      </Sheet>
    );
  }
  const ownVisit = visit.staffId === user.staff.id;
  const clinician = user.role === 'physio' || user.role === 'coach';
  const canStep = can(user.role, 'visits.step') && (!clinician || ownVisit);
  const canBook = can(user.role, 'visits.book');
  const next = canStep ? nextStep(visit.shown) : null;
  const asking = params.ask === 'cancel';
  const open = visit.status === 'booked' || visit.status === 'arrived';
  const wallet = await walletOf(appDb(), visit.clientId, istDay(new Date()));
  const late = visit.status === 'booked' && visit.shown === 'late';
  // Only whether the form is in, never what it says: the front desk does not read health answers.
  const wantsForm = visit.tone === 'phy' && open && can(user.role, 'visits.step');
  const formIn = wantsForm
    ? ((await intakeStatus(appDb(), user, [visit.clientId])).get(visit.clientId) ?? false)
    : false;
  // A physio or coach may open the calendar for a colleague's visit, but not that client's page.
  const pageHref = can(user.role, 'clients.view')
    ? `/clients/${visit.clientId}`
    : can(user.role, 'my_clients.view') && (await caresFor(user, visit.clientId))
      ? `/my-clients/${visit.clientId}`
      : null;

  return (
    <Sheet title={visit.clientName} closeHref={closeHref}>
      <div className="visit-sum">
        <span className={`svc ${visit.tone}`}>
          {visit.firstVisit ? `First visit, ${visit.serviceName.toLowerCase()}` : visit.serviceName}
        </span>
        <span className={`tag t-${visit.shown}`}>{SHOWN[visit.shown]}</span>
      </div>
      <dl className="facts">
        <dt>Day</dt>
        <dd>{longDay(visit.day)}</dd>
        <dt>Time</dt>
        <dd>
          {clockOf(visit.startMin)} to {clockOf(visit.endMin)}
        </dd>
        <dt>With</dt>
        <dd>{visit.staffName}</dd>
        <dt>Paid by</dt>
        <dd>
          {visit.packageName
            ? `Package: ${visit.packageName}`
            : visit.paidPaise > 0
              ? `${rupees(visit.paidPaise)} received`
              : `${rupees(visit.pricePaise)} on the day`}
        </dd>
      </dl>

      {asking && open && visit.change ? (
        <div className="confirm">
          <p>
            <strong>Cancel this visit?</strong>{' '}
            {visit.change.late
              ? visit.change.feePaise > 0
                ? `It is inside the notice period, so a late fee of ${rupees(visit.change.feePaise)} will be added. A manager can waive it.`
                : 'It is inside the notice period.'
              : 'It is in time, so there is no fee.'}{' '}
            {visit.change.credit === 'release'
              ? 'The session goes back into their package.'
              : visit.change.credit === 'use'
                ? 'The session will count as used.'
                : ''}
          </p>
          <div className="actions">
            <ActButton action={cancelVisitAction.bind(null, visit.id)} done={closeHref}>
              Yes, cancel it
            </ActButton>
            <Link
              className="btn quiet"
              href={hrefWith(path, params, { ask: null })}
              scroll={false}
              replace
            >
              Keep the visit
            </Link>
          </div>
        </div>
      ) : (
        <div className="actions">
          {next ? (
            <ActButton action={stepVisitAction.bind(null, visit.id, next.step)}>
              <Icon name="check" />
              {next.label}
            </ActButton>
          ) : null}
          {canBook && visit.status === 'booked' ? (
            <Link
              className="btn quiet"
              href={hrefWith(path, params, { visit: null, ask: null, move: visit.id })}
              scroll={false}
            >
              Move
            </Link>
          ) : null}
          {can(user.role, 'visits.cancel') && open ? (
            <Link
              className="btn quiet"
              href={hrefWith(path, params, { ask: 'cancel' })}
              scroll={false}
              replace
            >
              Cancel visit
            </Link>
          ) : null}
          {canStep && late ? (
            <ActButton
              className="btn quiet"
              action={stepVisitAction.bind(null, visit.id, 'no_show')}
              done={closeHref}
            >
              Did not come
            </ActButton>
          ) : null}
        </div>
      )}

      {visit.owesPaise > 0 && can(user.role, 'payments.take') ? (
        <PayForm
          appointmentId={visit.id}
          amountPaise={visit.owesPaise}
          label={`${visit.serviceName}, not from a package`}
        />
      ) : null}

      {wantsForm ? (
        <>
          <h3>Form before the visit</h3>
          {formIn ? (
            <p className="note">Filled in. The physio can read it.</p>
          ) : (
            <>
              <p className="note">Not filled in yet. It takes the client about two minutes.</p>
              <FormLink clientId={visit.clientId} />
            </>
          )}
        </>
      ) : null}

      <h3>Sessions</h3>
      <Wallet packages={wallet} />
      {pageHref ? (
        <p className="note">
          <Link className="link" href={pageHref}>
            Open {visit.clientName}&apos;s page
          </Link>
        </p>
      ) : null}
    </Sheet>
  );
}

/** Whether this physio or coach looks after this client, so the client's page would open. */
async function caresFor(user: CurrentUser, clientId: string): Promise<boolean> {
  try {
    await assertCares(appDb(), user, clientId);
    return true;
  } catch (error) {
    if (error instanceof AccessDeniedError) return false;
    throw error;
  }
}
