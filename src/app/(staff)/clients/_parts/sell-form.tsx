'use client';

import { useState } from 'react';
import { rupees } from '@/lib/money';
import { sellPackageAction } from '@/modules/packages/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

interface SaleType {
  id: string;
  name: string;
  pricePaise: number;
  validityDays: number;
  /** What is in it and how long it lasts, in words. */
  about: string;
}

const METHODS = [
  ['upi', 'UPI'],
  ['card', 'Card'],
  ['cash', 'Cash'],
  ['link', 'Send a payment link'],
] as const;

/** Adds days to a YYYY-MM-DD day without touching time zones. */
function plusDays(day: string, count: number): string {
  const at = new Date(`${day}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + count);
  return at.toISOString().slice(0, 10);
}

function readable(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

/**
 * Sell a package to one client: pick it, say when it starts and how they paid. The price is the
 * price list's; nobody types it. The sessions appear in the client's wallet at once.
 */
export function SellForm({
  clientId,
  clientName,
  branchId,
  today,
  types,
  done,
}: {
  clientId: string;
  clientName: string;
  branchId: string;
  today: string;
  types: SaleType[];
  done: string;
}) {
  const [typeId, setTypeId] = useState('');
  const [startsOn, setStartsOn] = useState(today);
  const [method, setMethod] = useState<(typeof METHODS)[number][0]>('upi');
  const { run, pending, problem } = useAct(done);
  const picked = types.find((type) => type.id === typeId);
  return (
    <form
      className="form sell"
      onSubmit={(event) => {
        event.preventDefault();
        if (!picked) return;
        run(() =>
          sellPackageAction({ clientId, packageTypeId: picked.id, branchId, method, startsOn }),
        );
      }}
    >
      <p className="note">For {clientName}</p>
      <fieldset className="choices">
        <legend className="label">Package</legend>
        {types.map((type) => (
          <label key={type.id} className={type.id === typeId ? 'choice on' : 'choice'}>
            <input
              type="radio"
              name="type"
              value={type.id}
              checked={type.id === typeId}
              onChange={() => {
                setTypeId(type.id);
              }}
            />
            <span className="who">
              <strong>{type.name}</strong>
              <span>{type.about}</span>
            </span>
            <b>{rupees(type.pricePaise)}</b>
          </label>
        ))}
      </fieldset>

      <label className="label" htmlFor="sell-start">
        First day
      </label>
      <input
        id="sell-start"
        type="date"
        value={startsOn}
        min={today}
        max={plusDays(today, 60)}
        required
        onChange={(event) => {
          setStartsOn(event.target.value);
        }}
      />
      {picked && startsOn ? (
        <p className="note">Use before {readable(plusDays(startsOn, picked.validityDays))}.</p>
      ) : null}

      <span className="label" id="sell-method">
        How they pay
      </span>
      <div className="chips" role="group" aria-labelledby="sell-method">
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
      {method === 'link' ? (
        <p className="note">
          In this demo the link is not sent and no real money moves. The payment is recorded and
          marked as a demo payment.
        </p>
      ) : null}

      <button className="btn wide" disabled={pending || !picked}>
        <Icon name="sell" />
        {picked ? `Sell for ${rupees(picked.pricePaise)}` : 'Pick a package'}
      </button>
      <Problem text={problem} />
    </form>
  );
}
