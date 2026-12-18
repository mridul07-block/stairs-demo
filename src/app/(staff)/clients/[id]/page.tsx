import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { appDb } from '@/db';
import { clockOf, dateLabel, istDay, relativeDay } from '@/lib/ist';
import { rupees } from '@/lib/money';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { can, requireAction } from '@/modules/access';
import { clientPage, type ClientVisit, type LedgerLine } from '@/modules/clients';
import { branchesFor, currentBranch } from '@/modules/org';
import { contentsOf, priceList, validityWords, walletOf } from '@/modules/packages';
import { TONE_OF } from '@/modules/scheduling';
import { Face } from '@/ui/face';
import { Icon } from '@/ui/icon';
import { Sheet } from '@/ui/sheet';
import { Wallet } from '@/ui/wallet';
import { BookSheet } from '../../_visits/book-sheet';
import { PayForm } from '../../_visits/pay-form';
import { VisitSheet } from '../../_visits/visit-sheet';
import { CareParts } from '../_parts/care-parts';
import { ClientForm } from '../_parts/client-form';
import { GiveForm } from '../_parts/give-form';
import { SellForm } from '../_parts/sell-form';
import { WaiveForm } from '../_parts/waive-form';

export const metadata: Metadata = { title: 'Client' };

const SOURCE: Record<string, string> = {
  meta_ad: 'An ad on Instagram or Facebook',
  google: 'Google',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  referral: 'Told by someone they know',
  walk_in: 'Walked in',
};

const STATUS: Record<string, [string, string]> = {
  booked: ['Booked', 'booked'],
  arrived: ['Here', 'here'],
  in_session: ['In session', 'now'],
  done: ['Finished', 'done'],
  cancelled: ['Cancelled', 'missed'],
  no_show: ['Did not come', 'noshow'],
};

const METHOD: Record<string, string> = {
  upi: 'UPI',
  card: 'Card',
  cash: 'Cash',
  link: 'Payment link',
};

/** How many lines of the session history show before "Show earlier". */
const LEDGER_FIRST = 10;

/** One line of the session history in plain words. */
function ledgerWords(line: LedgerLine, today: string): string {
  const visit = line.visitDay ? dateLabel(line.visitDay, today) : '';
  switch (line.kind) {
    case 'grant':
      return `Bought: ${line.packageName}`;
    case 'hold':
      return `Booked a visit for ${visit}`;
    case 'release':
      return `Given back: the visit on ${visit} was cancelled`;
    case 'use':
      return `Used on ${visit}`;
    case 'adjust':
      return `${line.delta > 0 ? 'Added' : 'Removed'} by hand: ${line.reason ?? ''}`;
  }
}

export default async function Page({
  params: route,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireAction('clients.view');
  const { id } = await route;
  const params = await searchParams;
  const db = appDb();
  const person = await clientPage(db, user, id);
  if (!person) notFound();
  const today = istDay(new Date());
  const wallet = await walletOf(db, person.id, today);
  const branch = await currentBranch(user);
  const path = `/clients/${person.id}`;
  const close = (keys: string[]) =>
    hrefWith(path, params, Object.fromEntries(keys.map((key) => [key, null])));

  const canSell = can(user.role, 'packages.sell');
  const canBook = can(user.role, 'visits.book');
  const canPay = can(user.role, 'payments.take');
  const canWaive = can(user.role, 'fees.waive');
  const canEdit = can(user.role, 'clients.edit');

  const openVisit = one(params.visit);
  const openFee = person.fees.find((fee) => fee.id === one(params.fee) && fee.status === 'due');
  const payVisit = person.past.find((visit) => visit.id === one(params.pay) && visit.owesPaise > 0);
  const [givePack, giveService] = (one(params.give) ?? '').split('.');
  const giveLine = wallet
    .find((pack) => pack.id === givePack)
    ?.lines.find((line) => line.serviceId === giveService);
  const dueFees = person.fees.filter((fee) => fee.status === 'due');
  const unpaid = person.past.filter((visit) => visit.owesPaise > 0);

  const visitRow = (visit: ClientVisit) => {
    const [label, tone] = STATUS[visit.status] ?? [visit.status, 'booked'];
    return (
      <li className="visit" key={visit.id}>
        <Link
          className="visit-main"
          href={hrefWith(path, params, { visit: visit.id })}
          scroll={false}
        >
          <span className="when">{relativeDay(visit.day, today)}</span>
          <span className="who">
            <strong>
              {clockOf(visit.startMin)}, {visit.firstVisit ? 'first visit' : visit.serviceName}
            </strong>
            <span>
              With {visit.staffName}
              {visit.branchName === person.homeBranchName ? '' : `, ${visit.branchName}`}
              {visit.source === 'whatsapp' ? ', booked on WhatsApp' : ''}
              {visit.owesPaise > 0 ? `, ${rupees(visit.owesPaise)} to collect` : ''}
            </span>
          </span>
          <span className={`tag t-${tone}`}>{label}</span>
        </Link>
      </li>
    );
  };

  const ledgerRow = (line: LedgerLine) => (
    <li key={line.id}>
      <span className={`dot ${TONE_OF[line.serviceKind] ?? ''}`} aria-hidden="true" />
      <span className="who">
        <strong>{ledgerWords(line, today)}</strong>
        <span>
          {line.serviceName}, {dateLabel(line.at, today)}
          {line.by ? `, by ${line.by}` : ''}
        </span>
      </span>
      <b>
        {line.delta > 0
          ? `+${String(line.delta)}`
          : line.delta < 0
            ? `−${String(-line.delta)}`
            : ''}
      </b>
    </li>
  );

  return (
    <>
      <p className="back">
        <Link className="link" href="/clients">
          <Icon name="prev" />
          All clients
        </Link>
      </p>
      <header className="head client-head">
        <div className="client-top">
          <Face name={person.fullName} big />
          <div>
            <h1>{person.fullName}</h1>
            <p>{person.need ?? `Client at ${person.homeBranchName}`}</p>
          </div>
        </div>
        <div className="side actions">
          {canBook && branch ? (
            <Link className="btn" href={hrefWith(path, params, { book: 'new' })} scroll={false}>
              <Icon name="calendar" />
              Book
            </Link>
          ) : null}
          {canSell ? (
            <Link className="btn quiet" href={hrefWith(path, params, { sell: 1 })} scroll={false}>
              <Icon name="sell" />
              Sell a package
            </Link>
          ) : null}
          {canEdit ? (
            <Link className="btn quiet" href={hrefWith(path, params, { edit: 1 })} scroll={false}>
              <Icon name="edit" />
              Edit
            </Link>
          ) : null}
        </div>
      </header>

      <div className="two client-cols">
        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>Sessions left</h2>
            </div>
            <Wallet packages={wallet} today={today} />
            {canWaive && wallet.some((pack) => pack.lines.some((line) => line.bookable)) ? (
              <details className="more-actions">
                <summary>Give a session back, or correct a count</summary>
                <ul>
                  {wallet.flatMap((pack) =>
                    pack.lines
                      .filter((line) => line.bookable)
                      .map((line) => (
                        <li key={`${pack.id}.${line.serviceId}`}>
                          <Link
                            className="link"
                            href={hrefWith(path, params, { give: `${pack.id}.${line.serviceId}` })}
                            scroll={false}
                          >
                            {line.name} in {pack.name}
                          </Link>
                        </li>
                      )),
                  )}
                </ul>
              </details>
            ) : null}
          </section>

          {dueFees.length + unpaid.length > 0 ? (
            <section className="panel">
              <div className="panel-head">
                <h2>
                  To collect <span className="count">{rupees(person.owesPaise)}</span>
                </h2>
              </div>
              <ul className="risks owed">
                {dueFees.map((fee) => (
                  <li key={fee.id}>
                    <span className="who">
                      <strong>
                        {fee.kind === 'no_show' ? 'No-show fee' : 'Late cancellation fee'}
                      </strong>
                      <span>
                        {fee.serviceName} on {dateLabel(fee.visitDay, today)}
                      </span>
                    </span>
                    <b className="money">{rupees(fee.amountPaise)}</b>
                    {canPay || canWaive ? (
                      <Link
                        className="btn small"
                        href={hrefWith(path, params, { fee: fee.id })}
                        scroll={false}
                      >
                        {canPay ? 'Collect' : 'Waive'}
                      </Link>
                    ) : null}
                  </li>
                ))}
                {unpaid.map((visit) => (
                  <li key={visit.id}>
                    <span className="who">
                      <strong>{visit.serviceName}, not from a package</strong>
                      <span>Visit on {dateLabel(visit.day, today)}</span>
                    </span>
                    <b className="money">{rupees(visit.owesPaise)}</b>
                    {canPay ? (
                      <Link
                        className="btn small"
                        href={hrefWith(path, params, { pay: visit.id })}
                        scroll={false}
                      >
                        Collect
                      </Link>
                    ) : null}
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          <section className="panel">
            <div className="panel-head">
              <h2>
                Coming up <span className="count">{person.upcoming.length}</span>
              </h2>
            </div>
            {person.upcoming.length === 0 ? (
              <p className="note">Nothing booked.</p>
            ) : (
              <ul className="visits">{person.upcoming.map(visitRow)}</ul>
            )}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>
                Past visits <span className="count">{person.pastCount}</span>
              </h2>
            </div>
            {person.past.length === 0 ? (
              <p className="note">No visits yet.</p>
            ) : (
              <ul className="visits">{person.past.map(visitRow)}</ul>
            )}
            {person.pastCount > person.past.length ? (
              <p className="note">The latest {person.past.length} are shown.</p>
            ) : null}
          </section>
        </div>

        <div className="stack">
          <section className="panel">
            <div className="panel-head">
              <h2>About</h2>
            </div>
            <dl className="facts">
              <dt>Mobile</dt>
              <dd>{person.phone ?? 'Not given'}</dd>
              <dt>Home branch</dt>
              <dd>{person.homeBranchName}</dd>
              <dt>Came from</dt>
              <dd>
                {SOURCE[person.source] ?? person.source}
                {person.adName ? `: "${person.adName}"` : ''}
              </dd>
              <dt>Client since</dt>
              <dd>{dateLabel(person.since, today)}</dd>
              <dt>Paid so far</dt>
              <dd>{rupees(person.paidPaise)}</dd>
            </dl>
            {person.leadId && can(user.role, 'leads.view') ? (
              <p className="note">
                <Link className="link" href={`/leads?lead=${person.leadId}`}>
                  Open their WhatsApp chat
                </Link>
              </p>
            ) : null}
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Session history</h2>
            </div>
            {person.ledger.length === 0 ? (
              <p className="note">
                Nothing yet. Every session bought, booked and used is listed here.
              </p>
            ) : (
              <>
                <ul className="ledger">{person.ledger.slice(0, LEDGER_FIRST).map(ledgerRow)}</ul>
                {person.ledger.length > LEDGER_FIRST ? (
                  <details className="more-actions">
                    <summary>Show {person.ledger.length - LEDGER_FIRST} earlier lines</summary>
                    <ul className="ledger">{person.ledger.slice(LEDGER_FIRST).map(ledgerRow)}</ul>
                  </details>
                ) : null}
              </>
            )}
            <p className="note">
              Lines are only ever added, never changed, so every count can be explained.
            </p>
          </section>

          <section className="panel">
            <div className="panel-head">
              <h2>Payments</h2>
            </div>
            {person.payments.length === 0 ? (
              <p className="note">No payments yet.</p>
            ) : (
              <ul className="ledger">
                {person.payments.map((paid) => (
                  <li key={paid.id}>
                    <span className="who">
                      <strong>{paid.what}</strong>
                      <span>
                        {dateLabel(paid.day, today)}, {METHOD[paid.method] ?? paid.method}
                        {paid.simulated ? ' (demo, no real money)' : ''}
                        {paid.takenBy ? `, taken by ${paid.takenBy}` : ''}
                      </span>
                    </span>
                    <b>{rupees(paid.amountPaise)}</b>
                  </li>
                ))}
              </ul>
            )}
            {person.fees.some((fee) => fee.status === 'waived') ? (
              <>
                <h3>Fees waived</h3>
                <ul className="ledger">
                  {person.fees
                    .filter((fee) => fee.status === 'waived')
                    .map((fee) => (
                      <li key={fee.id}>
                        <span className="who">
                          <strong>
                            {fee.kind === 'no_show' ? 'No-show fee' : 'Late cancellation fee'},{' '}
                            {dateLabel(fee.visitDay, today)}
                          </strong>
                          <span>
                            {fee.waiveReason ?? 'No reason kept'}
                            {fee.waivedBy ? `, by ${fee.waivedBy}` : ''}
                          </span>
                        </span>
                        <b>{rupees(fee.amountPaise)}</b>
                      </li>
                    ))}
                </ul>
              </>
            ) : null}
          </section>

          {person.oldPackages.length > 0 ? (
            <section className="panel">
              <div className="panel-head">
                <h2>Earlier packages</h2>
              </div>
              <ul className="ledger">
                {person.oldPackages.map((pack) => (
                  <li key={pack.id}>
                    <span className="who">
                      <strong>{pack.name}</strong>
                      <span>
                        Bought {dateLabel(pack.soldOn, today)}, ended{' '}
                        {dateLabel(pack.expiresOn, today)}
                      </span>
                    </span>
                    <b>{rupees(pack.pricePaise)}</b>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>
      </div>
      <CareParts user={user} clientId={person.id} />

      {openVisit ? <VisitSheet id={openVisit} user={user} path={path} params={params} /> : null}
      {canBook && branch && !openVisit && (one(params.book) ?? one(params.move)) ? (
        <BookSheet
          user={user}
          branchId={branch.id}
          path={path}
          params={params}
          day={today}
          client={{ id: person.id, fullName: person.fullName }}
        />
      ) : null}
      {canSell && one(params.sell) ? (
        <Sheet title="Sell a package" closeHref={close(['sell'])}>
          <SellForm
            clientId={person.id}
            clientName={person.fullName}
            branchId={inOwnBranch(person.homeBranchId, branch?.id)}
            today={today}
            done={close(['sell'])}
            types={(await priceList(db, { activeOnly: true })).map((type) => ({
              id: type.id,
              name: type.name,
              pricePaise: type.pricePaise,
              validityDays: type.validityDays,
              about:
                type.lines.length > 1
                  ? `${contentsOf(type.lines)}. Use within ${validityWords(type.validityDays)}.`
                  : `Use within ${validityWords(type.validityDays)}.`,
            }))}
          />
        </Sheet>
      ) : null}
      {openFee ? (
        <Sheet
          title={openFee.kind === 'no_show' ? 'No-show fee' : 'Late cancellation fee'}
          closeHref={close(['fee'])}
        >
          <p>
            {person.fullName} {openFee.kind === 'no_show' ? 'did not come to' : 'cancelled late'}{' '}
            {openFee.kind === 'no_show' ? 'the' : 'a'} {openFee.serviceName.toLowerCase()} visit on{' '}
            {dateLabel(openFee.visitDay, today)}.
          </p>
          {canPay ? (
            <PayForm
              feeId={openFee.id}
              amountPaise={openFee.amountPaise}
              label="Fee"
              done={close(['fee'])}
            />
          ) : null}
          {canWaive ? (
            <WaiveForm feeId={openFee.id} amountPaise={openFee.amountPaise} done={close(['fee'])} />
          ) : (
            <p className="note">A manager can waive this fee, with a reason.</p>
          )}
        </Sheet>
      ) : null}
      {payVisit && canPay ? (
        <Sheet title="Collect payment" closeHref={close(['pay'])}>
          <PayForm
            appointmentId={payVisit.id}
            amountPaise={payVisit.owesPaise}
            label={`${payVisit.serviceName} on ${dateLabel(payVisit.day, today)}, not from a package`}
            done={close(['pay'])}
          />
        </Sheet>
      ) : null}
      {giveLine && givePack && giveService && canWaive ? (
        <Sheet title="Change sessions by hand" closeHref={close(['give'])}>
          <GiveForm
            clientPackageId={givePack}
            serviceId={giveService}
            serviceName={giveLine.name}
            left={giveLine.left}
            done={close(['give'])}
          />
        </Sheet>
      ) : null}
      {canEdit && one(params.edit) ? (
        <Sheet title="Edit client" closeHref={close(['edit'])}>
          <ClientForm
            branches={await branchesFor(user)}
            branchId={person.homeBranchId}
            client={person}
            done={close(['edit'])}
          />
        </Sheet>
      ) : null}
    </>
  );
}

/** A sale is recorded at the branch the desk is working in, or the client's own. */
function inOwnBranch(homeBranchId: string, currentBranchId: string | undefined): string {
  return currentBranchId ?? homeBranchId;
}
