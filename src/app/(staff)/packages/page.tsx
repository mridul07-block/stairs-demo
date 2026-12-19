import type { Metadata } from 'next';
import Link from 'next/link';
import { appDb } from '@/db';
import { addDays, dateLabel, istDay, mondayOf, relativeDay } from '@/lib/ist';
import { lakh, rupees } from '@/lib/money';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { can, requireAction } from '@/modules/access';
import { currentBranch } from '@/modules/org';
import {
  builderServices,
  contentsOf,
  PACKAGE_TABS,
  packageBoard,
  priceList,
  validityWords,
  type PackageRow,
  type PackageTab,
} from '@/modules/packages';
import { ChartPanel, Columns, HUE, KIND_HUE, Meter, Ring } from '@/ui/charts';
import { Face } from '@/ui/face';
import { Icon } from '@/ui/icon';
import { PageHead } from '@/ui/page-head';
import { Sheet } from '@/ui/sheet';
import { TypeForm } from './_parts/type-form';

export const metadata: Metadata = { title: 'Packages' };

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction('packages.view');
  const params = await searchParams;
  const branch = await currentBranch(user);
  if (!branch) {
    return <PageHead title="Packages" sub="You are not linked to a branch yet. Ask the owner." />;
  }
  const path = '/packages';
  const db = appDb();
  const today = istDay(new Date());
  const view = one(params.view) === 'prices' ? 'prices' : 'clients';
  const canBuild = can(user.role, 'catalogue.edit');

  const views = (
    <div className="chips view-switch" role="group" aria-label="Show">
      <Link href={path} aria-pressed={view === 'clients'} scroll={false}>
        What clients hold
      </Link>
      <Link href={`${path}?view=prices`} aria-pressed={view === 'prices'} scroll={false}>
        Price list
      </Link>
    </div>
  );

  if (view === 'prices') {
    const list = await priceList(db);
    const warned = list.filter((type) => type.active && type.warning);
    const typeId = one(params.type);
    const editing = canBuild && typeId ? list.find((type) => type.id === typeId) : undefined;
    const building = canBuild && (typeId === 'new' || editing);
    return (
      <>
        <PageHead
          title="Packages"
          sub="What you sell. A package's price is always the sum of its lines."
          side={
            canBuild ? (
              <Link className="btn" href={hrefWith(path, params, { type: 'new' })} scroll={false}>
                <Icon name="plus" />
                New package
              </Link>
            ) : null
          }
        />
        {views}
        {warned.length > 0 ? (
          <div className="advice">
            <p>
              <strong>
                {warned.length === 1
                  ? 'One price needs a look.'
                  : `${String(warned.length)} prices need a look.`}
              </strong>{' '}
              A bigger size should not cost more than buying the smaller one several times. They are
              marked below.
            </p>
          </div>
        ) : null}
        <div className="panel table-wrap">
          <table className="price-table">
            <thead>
              <tr>
                <th>Package</th>
                <th>Price</th>
                <th>Use within</th>
                <th>Clients now, all branches</th>
                {canBuild ? <th></th> : null}
              </tr>
            </thead>
            <tbody>
              {list.map((type) => (
                <tr key={type.id} className={type.active ? '' : 'off'}>
                  <td>
                    <strong>{type.name}</strong>
                    <span>{contentsOf(type.lines)}</span>
                    {type.active ? null : <span>Not on sale now</span>}
                    {type.active && type.warning ? (
                      <span className="warning">
                        <Icon name="warn" />
                        {type.warning}
                      </span>
                    ) : null}
                  </td>
                  <td data-label="Price">{rupees(type.pricePaise)}</td>
                  <td data-label="Use within">{validityWords(type.validityDays)}</td>
                  <td data-label="Clients now">{type.clientsNow}</td>
                  {canBuild ? (
                    <td>
                      <Link
                        className="btn small quiet"
                        href={hrefWith(path, params, { type: type.id })}
                        scroll={false}
                        aria-label={`Edit ${type.name}`}
                      >
                        Edit
                      </Link>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        {building ? (
          <Sheet
            title={editing ? 'Edit package' : 'New package'}
            closeHref={hrefWith(path, params, { type: null })}
          >
            <TypeForm
              services={await builderServices(db)}
              type={
                editing
                  ? {
                      id: editing.id,
                      name: editing.name,
                      validityDays: editing.validityDays,
                      family: editing.family ?? '',
                      familySize: editing.familySize,
                      active: editing.active,
                      lines: editing.lines.map((line) => ({
                        serviceId: line.serviceId,
                        quantity: line.quantity,
                        linePricePaise: line.linePricePaise,
                      })),
                      clientsNow: editing.clientsNow,
                    }
                  : undefined
              }
              families={[
                ...new Set(list.flatMap((type) => (type.family ? [type.family] : []))),
              ].sort()}
              done={hrefWith(path, params, { type: null })}
            />
          </Sheet>
        ) : null}
      </>
    );
  }

  const wanted = one(params.show);
  const tab: PackageTab = PACKAGE_TABS.find((item) => item === wanted) ?? 'active';
  const board = await packageBoard(db, user, { branchId: branch.id, tab, today });

  const TAB_LABEL: Record<PackageTab, string> = {
    active: 'Active',
    ending: 'Ends soon',
    quiet: 'Gone quiet',
    finished: 'Finished',
  };
  const TAB_NOTE: Record<PackageTab, string> = {
    active: 'Every package with something still to give, soonest last day first.',
    ending: `Last day within ${String(board.endingDays)} days. A message now is the easiest renewal.`,
    quiet: `Sessions left, nothing booked, and no visit for ${String(board.quietDays)} days. Worth ${lakh(board.quietPaise)} in sessions already paid for.`,
    finished: `Ended or used up in the last 30 days. ${String(board.notRenewed.count)} of these clients have not bought again.`,
  };
  const EMPTY: Record<PackageTab, string> = {
    active: 'No active packages at this branch.',
    ending: 'No package ends soon.',
    quiet: 'Nobody with sessions left has gone quiet.',
    finished: 'No package finished in the last 30 days.',
  };

  const thisWeek = mondayOf(today);
  const weeks = Array.from({ length: 8 }, (_, index) => {
    const weekStart = addDays(thisWeek, index * 7);
    const found = board.endingByWeek.find((week) => week.weekStart === weekStart);
    return { weekStart, count: found?.count ?? 0, valuePaise: found?.valuePaise ?? 0 };
  });
  const weekName = (weekStart: string, index: number) =>
    index === 0 ? 'This week' : index === 1 ? 'Next week' : dateLabel(weekStart);
  const owed = board.owedByKind.filter((kind) => kind.owedPaise > 0);
  const lastTwo = (row: PackageRow) =>
    tab === 'finished' ? (
      <>
        <td data-label="Ended">{dateLabel(row.expiresOn, today)}</td>
        <td data-label="Since then">
          {row.renewed ? (
            <span className="tag c-ok">Bought again</span>
          ) : (
            <span className="tag c-quiet">Not renewed</span>
          )}
        </td>
      </>
    ) : (
      <>
        <td data-label="Last day">{dateLabel(row.expiresOn, today)}</td>
        <td data-label={tab === 'quiet' ? 'Last came' : 'Next visit'}>
          {tab === 'quiet'
            ? row.lastVisit
              ? dateLabel(row.lastVisit, today)
              : 'Never came'
            : row.nextVisit
              ? relativeDay(row.nextVisit, today)
              : 'Nothing booked'}
        </td>
      </>
    );

  return (
    <>
      <PageHead
        title="Packages"
        sub={`${branch.name}. What clients have bought, and what is left.`}
      />
      {views}
      <div className="numbers">
        <div>
          <b>{board.counts.active.toLocaleString('en-IN')}</b>
          <span>active packages</span>
        </div>
        <div>
          <b>{board.counts.ending}</b>
          <span>end within {board.endingDays} days</span>
        </div>
        <div>
          <b>{lakh(board.owedPaise)}</b>
          <span>paid for, not yet given</span>
        </div>
        <div>
          <b>{board.notRenewed.count}</b>
          <span>finished and not renewed</span>
        </div>
      </div>

      <div className="two">
        <ChartPanel
          title="When do packages end?"
          note="Active packages by the week of their last day"
          table={[
            ['Week', 'Packages ending', 'What they cost'],
            ...weeks.map((week, index) => [
              weekName(week.weekStart, index),
              week.count,
              rupees(week.valuePaise),
            ]),
          ]}
        >
          <Columns
            items={weeks.map((week, index) => ({
              name: weekName(week.weekStart, index),
              value: week.count,
              tone: index < 2 ? ('high' as const) : undefined,
              tip: {
                main: `${String(week.count)} ${week.count === 1 ? 'package ends' : 'packages end'}`,
                note: `Week of ${dateLabel(week.weekStart, today)}, cost ${rupees(week.valuePaise)}`,
              },
            }))}
          />
        </ChartPanel>
        <ChartPanel
          title="What do we still owe?"
          note="Money already collected for sessions and plan time not yet given"
          table={[
            ['Service', 'Still owed'],
            ...owed.map((kind) => [kind.name, rupees(kind.owedPaise)]),
            ['All', rupees(board.owedPaise)],
          ]}
        >
          {owed.length >= 2 ? (
            <Ring
              label="Money collected for what is not yet given"
              parts={owed.slice(0, 5).map((kind) => ({
                name: kind.name,
                value: kind.owedPaise,
                color: KIND_HUE[kind.kind] ?? HUE.grey,
                label: lakh(kind.owedPaise),
              }))}
              total={{ value: lakh(board.owedPaise), note: 'still to give' }}
              inner={62}
            />
          ) : (
            <p className="note">
              {owed[0] ? `${owed[0].name}: ${rupees(owed[0].owedPaise)}` : 'Nothing is owed.'}
            </p>
          )}
        </ChartPanel>
      </div>

      <div className="chips" role="group" aria-label="Which packages">
        {PACKAGE_TABS.map((item) => (
          <Link
            key={item}
            href={hrefWith(path, params, { show: item === 'active' ? null : item })}
            aria-pressed={tab === item}
            scroll={false}
          >
            {TAB_LABEL[item]} <span className="count">{board.counts[item]}</span>
          </Link>
        ))}
      </div>
      <p className="note tab-note">{TAB_NOTE[tab]}</p>
      {board.rows.length === 0 ? (
        <section className="panel">
          <p className="note">{EMPTY[tab]}</p>
        </section>
      ) : (
        <div className="panel table-wrap">
          <table className="clients-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Sessions left</th>
                <th>{tab === 'finished' ? 'Ended' : 'Last day'}</th>
                <th>
                  {tab === 'finished' ? 'Since then' : tab === 'quiet' ? 'Last came' : 'Next visit'}
                </th>
                <th>{tab === 'finished' ? 'Cost' : 'Still owed'}</th>
              </tr>
            </thead>
            <tbody>
              {board.rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link className="name" href={`/clients/${row.clientId}`}>
                      <Face name={row.clientName} />
                      <span>
                        <strong>{row.clientName}</strong>
                        <span>{row.name}</span>
                      </span>
                    </Link>
                  </td>
                  <td data-label="Sessions left">
                    {row.total > 0
                      ? `${String(row.left)} of ${String(row.total)}`
                      : 'A plan, no sessions'}
                    <Meter
                      value={row.left}
                      total={row.total}
                      label={`${String(row.left)} of ${String(row.total)} sessions left`}
                      tone={row.left <= 2 ? 'warn' : 'run'}
                    />
                    {row.booked > 0 ? <span>{row.booked} more booked</span> : null}
                  </td>
                  {lastTwo(row)}
                  <td data-label={tab === 'finished' ? 'Cost' : 'Still owed'}>
                    {rupees(tab === 'finished' ? row.pricePaise : row.owedPaise)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {board.counts[tab] > board.rows.length ? (
        <p className="note list-more">
          Showing the first {board.rows.length} of {board.counts[tab].toLocaleString('en-IN')}.
        </p>
      ) : null}
    </>
  );
}
