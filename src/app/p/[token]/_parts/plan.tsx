import { PainLine } from '@/app/(staff)/my-clients/_parts/pain-line';
import { clockOf, longDay } from '@/lib/ist';
import { painChange, type ClientPlan } from '@/modules/care';
import { Wallet } from '@/ui/wallet';

/**
 * "My plan": what the client has left, when they come next, their exercises and their pain
 * scores. Facts only: nothing here tells the client what to do about their body.
 */
export function Plan({ plan }: { plan: ClientPlan }) {
  const change = painChange(plan.pain);
  const next = plan.nextVisit;
  return (
    <>
      <header className="head">
        <div>
          <h1>My plan</h1>
          <p>Hello {plan.firstName}. This is where things stand today.</p>
        </div>
      </header>
      <div className="stack">
        <section className="panel">
          <div className="panel-head">
            <h2>Sessions left</h2>
          </div>
          <Wallet packages={plan.wallet} today={plan.today} />
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Next visit</h2>
          </div>
          {next ? (
            <dl className="facts">
              <dt>Day</dt>
              <dd>{longDay(next.day)}</dd>
              <dt>Time</dt>
              <dd>{clockOf(next.startMin)}</dd>
              <dt>What</dt>
              <dd>{next.serviceName}</dd>
              <dt>With</dt>
              <dd>{next.staffName}</dd>
              <dt>Where</dt>
              <dd>{next.branchName}</dd>
            </dl>
          ) : (
            <p className="note">No visit is booked. The front desk can book one for you.</p>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Your exercises</h2>
          </div>
          {plan.exercises.length > 0 ? (
            <ul className="moves">
              {plan.exercises.map((item) => (
                <li key={item.id}>
                  <strong>{item.name}</strong>
                  <span>{item.how}</span>
                  <b>{item.dose}</b>
                </li>
              ))}
            </ul>
          ) : (
            <p className="note">No exercises have been given yet.</p>
          )}
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Pain, out of 10</h2>
          </div>
          <PainLine points={plan.pain} today={plan.today} />
        </section>

        <section className="panel">
          <div className="panel-head">
            <h2>Share your progress</h2>
          </div>
          <div className="share-card">
            <p className="share-brand">STAIRS</p>
            <p className="share-name">{plan.firstName}</p>
            <dl>
              <div>
                <dt>Visits done</dt>
                <dd>{plan.visitsDone}</dd>
              </div>
              {change && change.change < 0 ? (
                <div>
                  <dt>Pain, out of 10</dt>
                  <dd>
                    {change.first} to {change.last}
                  </dd>
                </div>
              ) : null}
            </dl>
          </div>
          <p className="note">To save it, take a screenshot of the card.</p>
        </section>
      </div>
    </>
  );
}
