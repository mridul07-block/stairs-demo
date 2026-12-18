'use client';

import { useState } from 'react';
import { rupees } from '@/lib/money';
import { waiveFeeAction } from '@/modules/packages/actions';
import { Problem, useAct } from '@/ui/act';

/** A manager lets a client off a fee. The reason is required and kept with the manager's name. */
export function WaiveForm({
  feeId,
  amountPaise,
  done,
}: {
  feeId: string;
  amountPaise: number;
  done: string;
}) {
  const [reason, setReason] = useState('');
  const { run, pending, problem } = useAct(done);
  return (
    <form
      className="pay"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => waiveFeeAction(feeId, reason));
      }}
    >
      <p>
        <strong>Or waive it.</strong> The reason and your name are kept with the fee.
      </p>
      <label className="label" htmlFor="waive-reason">
        Reason
      </label>
      <input
        id="waive-reason"
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
        }}
        required
        minLength={3}
        maxLength={200}
        placeholder="For example: was unwell, told us by phone"
        autoComplete="off"
      />
      <button className="btn quiet" disabled={pending || reason.trim().length < 3}>
        Waive {rupees(amountPaise)}
      </button>
      <Problem text={problem} />
    </form>
  );
}
