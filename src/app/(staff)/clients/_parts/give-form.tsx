'use client';

import { useState } from 'react';
import { adjustSessionsAction } from '@/modules/packages/actions';
import { Problem, useAct } from '@/ui/act';

/**
 * A manager adds a session back or takes one off, with a reason. It becomes a new line in the
 * client's session history; nothing earlier is changed.
 */
export function GiveForm({
  clientPackageId,
  serviceId,
  serviceName,
  left,
  done,
}: {
  clientPackageId: string;
  serviceId: string;
  serviceName: string;
  left: number;
  done: string;
}) {
  const [delta, setDelta] = useState(1);
  const [reason, setReason] = useState('');
  const { run, pending, problem } = useAct(done);
  return (
    <form
      className="pay"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => adjustSessionsAction({ clientPackageId, serviceId, delta, reason }));
      }}
    >
      <p>
        <strong>{serviceName}:</strong> {left} left now.
      </p>
      <div className="chips" role="group" aria-label="What to do">
        <button
          type="button"
          aria-pressed={delta === 1}
          onClick={() => {
            setDelta(1);
          }}
        >
          Give one back
        </button>
        <button
          type="button"
          aria-pressed={delta === -1}
          disabled={left < 1}
          onClick={() => {
            setDelta(-1);
          }}
        >
          Take one off
        </button>
      </div>
      <label className="label" htmlFor="give-reason">
        Reason
      </label>
      <input
        id="give-reason"
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
        }}
        required
        minLength={3}
        maxLength={200}
        placeholder="For example: no-show forgiven, family emergency"
        autoComplete="off"
      />
      <button className="btn" disabled={pending || reason.trim().length < 3}>
        {delta > 0 ? 'Give one session back' : 'Take one session off'}
      </button>
      <p className="note">This adds a line to the session history with your name and the reason.</p>
      <Problem text={problem} />
    </form>
  );
}
