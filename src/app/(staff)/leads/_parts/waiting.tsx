import Link from 'next/link';
import { hrefWith, type SearchParams } from '@/lib/params';
import { SOURCE_LABEL, span, minutesBetween, type Waiting } from '@/modules/leads';
import { whole } from '@/ui/charts';
import { Face } from '@/ui/face';

/** The people whose last message nobody has answered, the longest wait first. */
export function WaitingList({
  waiting,
  path,
  params,
  now,
}: {
  waiting: Waiting;
  path: string;
  params: SearchParams;
  now: Date;
}) {
  const hidden = waiting.count - waiting.people.length;
  return (
    <section className="panel">
      <div className="panel-head">
        <div>
          <h2>
            Waiting for a reply <span className="count">{whole(waiting.count)}</span>
          </h2>
          <p>
            {waiting.count === 0
              ? 'Nobody is waiting. Every chat has an answer.'
              : 'They wrote last and nobody has answered. The longest wait is first.'}
          </p>
        </div>
      </div>
      {waiting.people.length > 0 ? (
        <ul className="lead-waiting">
          {waiting.people.map((person) => (
            <li key={person.id}>
              <Link
                className="lead-waiting-row"
                href={hrefWith(path, params, { lead: person.id, ask: null })}
                scroll={false}
              >
                <Face name={person.name} />
                <span className="who">
                  <strong>{person.name}</strong>
                  <span>
                    {person.wants ? `${person.wants}, from ` : 'From '}
                    {SOURCE_LABEL[person.source]}
                  </span>
                </span>
                <span className="lead-waited">
                  Waiting {span(minutesBetween(person.waitingSince, now))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      ) : null}
      {hidden > 0 ? <p className="note">and {whole(hidden)} more waiting.</p> : null}
    </section>
  );
}
