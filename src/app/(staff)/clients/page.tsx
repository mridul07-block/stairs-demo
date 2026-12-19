import type { Metadata } from 'next';
import Link from 'next/link';
import { appDb } from '@/db';
import { clockOf, dateLabel, istDay, relativeDay } from '@/lib/ist';
import { rupees } from '@/lib/money';
import { hrefWith, one, type SearchParams } from '@/lib/params';
import { can, requireAction } from '@/modules/access';
import {
  CLIENT_FILTERS,
  clientList,
  STATE_LABEL,
  type ClientFilter,
  type ClientRow,
  type ClientState,
} from '@/modules/clients';
import { branchesFor, currentBranch } from '@/modules/org';
import { ChartPanel, Columns, HUE, Meter, Ring, whole } from '@/ui/charts';
import { Face } from '@/ui/face';
import { Icon } from '@/ui/icon';
import { PageHead } from '@/ui/page-head';
import { Sheet } from '@/ui/sheet';
import { ClientForm } from './_parts/client-form';

export const metadata: Metadata = { title: 'Clients' };

const FILTER_LABEL: Record<ClientFilter, string> = {
  all: 'Everyone',
  quiet: 'Gone quiet',
  ending: 'Package ends soon',
  new: 'First visit booked',
  owing: 'Money to collect',
};

const EMPTY: Record<ClientFilter, string> = {
  all: 'No clients at this branch yet.',
  quiet: 'Nobody with sessions left has gone quiet.',
  ending: 'No package ends soon.',
  new: 'No first visits are booked.',
  owing: 'Nobody owes anything.',
};

const SHOWN = 60;

/** The ring's own words: "First visit" there means never come, booked or not. */
const RING_LABEL: Record<ClientState, string> = { ...STATE_LABEL, new: 'Not come yet' };

/** The states in the order the ring draws them, with their colour and the filter they open. */
const STATE_PARTS: { state: ClientState; color: string; show?: ClientFilter }[] = [
  { state: 'ok', color: HUE.phy },
  { state: 'ending', color: HUE.mas, show: 'ending' },
  { state: 'quiet', color: '#B5483A', show: 'quiet' },
  { state: 'new', color: HUE.run },
  { state: 'none', color: HUE.grey },
];

/** The filters worth a call, as columns. */
const CALL_FIRST: ClientFilter[] = ['quiet', 'ending', 'owing', 'new'];

export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction('clients.view');
  const params = await searchParams;
  const branch = await currentBranch(user);
  if (!branch) {
    return <PageHead title="Clients" sub="You are not linked to a branch yet. Ask the owner." />;
  }
  const path = '/clients';
  const wanted = one(params.show);
  const filter = CLIENT_FILTERS.find((item) => item === wanted) ?? 'all';
  const query = (one(params.q) ?? '').slice(0, 60);
  const today = istDay(new Date());
  const list = await clientList(appDb(), user, {
    branchId: branch.id,
    filter,
    query,
    today,
    limit: SHOWN,
  });
  const canEdit = can(user.role, 'clients.edit');
  const adding = canEdit && one(params.add) !== undefined;

  const sessions = (row: ClientRow) =>
    row.total > 0 ? `${String(row.left)} of ${String(row.total)}` : '–';
  const next = (row: ClientRow) =>
    row.nextVisit
      ? `${relativeDay(row.nextVisit.day, today)}, ${clockOf(row.nextVisit.min)}`
      : 'Nothing booked';

  return (
    <>
      <PageHead
        title="Clients"
        sub={`${branch.name}. Click a name to see everything about them.`}
        side={
          canEdit ? (
            <Link className="btn" href={hrefWith(path, params, { add: 1 })} scroll={false}>
              <Icon name="plus" />
              Add a client
            </Link>
          ) : null
        }
      />
      {list.counts.all > 0 ? (
        <div className="row even">
          <ChartPanel
            title="Where do clients stand?"
            note={`All ${whole(list.counts.all)} clients at ${branch.name}. Click a part to see who.`}
            table={[
              ['State', 'Clients'],
              ...STATE_PARTS.map((part) => [RING_LABEL[part.state], list.states[part.state]]),
            ]}
          >
            <Ring
              label="Clients by state"
              parts={STATE_PARTS.map((part) => ({
                name: RING_LABEL[part.state],
                value: list.states[part.state],
                color: part.color,
                href: hrefWith(path, params, { show: part.show ?? null, add: null }),
              }))}
              total={{ value: whole(list.counts.all), note: 'clients' }}
            />
          </ChartPanel>
          <ChartPanel
            title="Who to call first"
            note="Each column opens the list of those clients"
            table={[
              ['Who', 'Clients'],
              ...CALL_FIRST.map((item) => [FILTER_LABEL[item], list.counts[item]]),
            ]}
          >
            <Columns
              items={CALL_FIRST.map((item) => ({
                name: FILTER_LABEL[item],
                value: list.counts[item],
                tone: item === 'quiet' || item === 'ending' ? ('high' as const) : undefined,
                href: hrefWith(path, params, { show: item, add: null }),
              }))}
            />
          </ChartPanel>
        </div>
      ) : null}
      <div className="list-tools">
        <div className="chips" role="group" aria-label="Show">
          {CLIENT_FILTERS.map((item) => (
            <Link
              key={item}
              href={hrefWith(path, params, { show: item === 'all' ? null : item, add: null })}
              aria-pressed={filter === item}
              scroll={false}
            >
              {FILTER_LABEL[item]} <span className="count">{list.counts[item]}</span>
            </Link>
          ))}
        </div>
        <form className="list-find" action={path} role="search">
          {filter === 'all' ? null : <input type="hidden" name="show" value={filter} />}
          <label className="sr" htmlFor="find-client">
            Find a client by name
          </label>
          <input
            id="find-client"
            name="q"
            type="search"
            defaultValue={query}
            placeholder="Find by name"
            autoComplete="off"
          />
          <button className="btn quiet small">
            <Icon name="search" />
            Find
          </button>
        </form>
      </div>

      {list.rows.length === 0 ? (
        <section className="panel">
          <p className="note">
            {query.trim().length >= 2 ? `Nobody here matches "${query}".` : EMPTY[filter]}
          </p>
        </section>
      ) : (
        <div className="panel table-wrap">
          <table className="clients-table">
            <thead>
              <tr>
                <th>Client</th>
                <th>Package</th>
                <th>Sessions left</th>
                <th>Next visit</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {list.rows.map((row) => (
                <tr key={row.id}>
                  <td>
                    <Link className="name" href={`/clients/${row.id}`}>
                      <Face name={row.fullName} />
                      <span>
                        <strong>{row.fullName}</strong>
                        <span>{row.need ?? ''}</span>
                      </span>
                    </Link>
                  </td>
                  <td data-label="Package">
                    {row.packageName ?? 'None yet'}
                    {row.morePackages > 0 ? ` and ${String(row.morePackages)} more` : ''}
                    {row.expiresOn && row.state === 'ending' ? (
                      <span>Last day {dateLabel(row.expiresOn, today)}</span>
                    ) : null}
                  </td>
                  <td data-label="Sessions left">
                    {sessions(row)}
                    <Meter
                      value={row.left}
                      total={row.total}
                      label={`${String(row.left)} of ${String(row.total)} sessions left`}
                      tone={row.state === 'ending' || row.left <= 2 ? 'warn' : 'run'}
                    />
                  </td>
                  <td data-label="Next visit">
                    {next(row)}
                    {row.state === 'quiet' && row.lastVisit ? (
                      <span>Last came {dateLabel(row.lastVisit, today)}</span>
                    ) : null}
                  </td>
                  <td data-label="Status">
                    <span className={`tag c-${row.state === 'none' ? 'new' : row.state}`}>
                      {STATE_LABEL[row.state]}
                    </span>
                    {row.owesPaise > 0 ? <span>{rupees(row.owesPaise)} to collect</span> : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {list.matching > list.rows.length ? (
        <p className="note list-more">
          Showing {list.rows.length} of {list.matching.toLocaleString('en-IN')}. Type part of a name
          above to find someone.
        </p>
      ) : null}

      {adding ? (
        <Sheet title="Add a client" closeHref={hrefWith(path, params, { add: null })}>
          <ClientForm branches={await branchesFor(user)} branchId={branch.id} />
        </Sheet>
      ) : null}
    </>
  );
}
