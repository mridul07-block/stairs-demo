import type { Metadata } from 'next';
import Link from 'next/link';
import { appDb } from '@/db';
import { clock, dateLabel, istDay, relativeDay } from '@/lib/ist';
import { one, type SearchParams } from '@/lib/params';
import { requireAction } from '@/modules/access';
import { myClients } from '@/modules/care';
import { Face } from '@/ui/face';
import { Icon } from '@/ui/icon';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'My clients' };

/** The clients this physio or coach has seen or is booked to see, soonest visit first. */
export default async function Page({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAction('my_clients.view');
  const params = await searchParams;
  const query = (one(params.q) ?? '').trim().slice(0, 80);
  const now = new Date();
  const today = istDay(now);
  const { clients, total } = await myClients(appDb(), user, { query }, now);

  return (
    <>
      <PageHead title="My clients" sub="The people you are treating or coaching" />
      <form className="search my-search" role="search" action="/my-clients">
        <Icon name="search" />
        <input
          type="search"
          name="q"
          defaultValue={query}
          placeholder="Find by name"
          aria-label="Find a client by name"
          maxLength={80}
        />
        <button className="btn small">Find</button>
      </form>
      <section className="panel table-wrap">
        {clients.length === 0 ? (
          <p className="note my-empty">
            {query
              ? `None of your clients has a name with "${query}" in it.`
              : 'You have not seen anyone yet, and nobody is booked with you.'}
          </p>
        ) : (
          <table className="stacked">
            <thead>
              <tr>
                <th>Client</th>
                <th>Next visit</th>
                <th>Last visit</th>
                <th>Sessions left</th>
              </tr>
            </thead>
            <tbody>
              {clients.map((person) => (
                <tr key={person.id}>
                  <td>
                    <Link className="name" href={`/my-clients/${person.id}`}>
                      <Face name={person.fullName} />
                      <span>
                        <strong>{person.fullName}</strong>
                        <span>{person.need ?? ''}</span>
                      </span>
                    </Link>
                  </td>
                  <td data-label="Next visit">
                    {person.nextAt
                      ? `${relativeDay(istDay(person.nextAt), today)}, ${clock(person.nextAt)}`
                      : 'None booked'}
                  </td>
                  <td data-label="Last visit">
                    {person.lastAt ? dateLabel(istDay(person.lastAt), today) : 'Not yet'}
                  </td>
                  <td data-label="Sessions left">
                    {person.sessions
                      ? `${person.sessions.left} of ${person.sessions.total}`
                      : 'No package'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {total > clients.length ? (
        <p className="note">
          Showing {clients.length} of {total.toLocaleString('en-IN')}. Type a name to find someone
          else.
        </p>
      ) : null}
    </>
  );
}
