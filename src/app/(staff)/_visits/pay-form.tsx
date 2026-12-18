'use client';

import { useState } from 'react';
import { rupees } from '@/lib/money';
import { takePaymentAction } from '@/modules/packages/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

const METHODS = [
  ['upi', 'UPI'],
  ['card', 'Card'],
  ['cash', 'Cash'],
] as const;

/** Record money received at the desk for one visit or one fee. No real money moves in the demo. */
export function PayForm({
  appointmentId,
  feeId,
  amountPaise,
  label,
  done,
}: {
  appointmentId?: string;
  feeId?: string;
  amountPaise: number;
  label: string;
  /** Where to go once it is recorded, when the form sits in its own panel. */
  done?: string;
}) {
  const [method, setMethod] = useState<(typeof METHODS)[number][0]>('upi');
  const { run, pending, problem } = useAct(done);
  return (
    <form
      className="pay"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => takePaymentAction({ appointmentId, feeId, method }));
      }}
    >
      <p>
        <strong>{rupees(amountPaise)} to collect.</strong> {label}
      </p>
      <div className="chips" role="group" aria-label="How they paid">
        {METHODS.map(([key, name]) => (
          <button
            key={key}
            type="button"
            aria-pressed={method === key}
            onClick={() => {
              setMethod(key);
            }}
          >
            {name}
          </button>
        ))}
      </div>
      <button className="btn" disabled={pending}>
        <Icon name="pay" />
        Mark {rupees(amountPaise)} as received
      </button>
      <Problem text={problem} />
    </form>
  );
}
