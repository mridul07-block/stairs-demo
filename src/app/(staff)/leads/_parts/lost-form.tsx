'use client';

import Link from 'next/link';
import { useState } from 'react';
import { loseLeadAction } from '@/modules/leads/actions';
import { Problem, useAct } from '@/ui/act';

/** Asks why a lead was lost before marking it. The reason is required. */
export function LostForm({
  leadId,
  reasons,
  max,
  doneHref,
}: {
  leadId: string;
  /** Common reasons, offered as one-tap choices. */
  reasons: readonly string[];
  /** The longest reason that is kept. */
  max: number;
  /** The same panel without this form. */
  doneHref: string;
}) {
  const [reason, setReason] = useState('');
  const { run, pending, problem } = useAct(doneHref);
  return (
    <form
      className="confirm lead-lost"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => loseLeadAction(leadId, reason));
      }}
    >
      <label>
        Why was this lead lost?
        <input
          value={reason}
          maxLength={max}
          required
          autoComplete="off"
          onChange={(event) => {
            setReason(event.target.value);
          }}
        />
      </label>
      <div className="chips" role="group" aria-label="Common reasons">
        {reasons.map((item) => (
          <button
            key={item}
            type="button"
            aria-pressed={reason === item}
            onClick={() => {
              setReason(item);
            }}
          >
            {item}
          </button>
        ))}
      </div>
      <div className="actions">
        <button className="btn" disabled={pending}>
          Mark as lost
        </button>
        <Link className="btn quiet" href={doneHref} scroll={false} replace>
          Keep it open
        </Link>
      </div>
      <Problem text={problem} />
    </form>
  );
}
