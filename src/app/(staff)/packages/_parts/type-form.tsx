'use client';

import { useEffect, useRef, useState } from 'react';
import { rupees } from '@/lib/money';
import { previewTypeAction, saveTypeAction } from '@/modules/packages/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

interface ServiceOption {
  id: string;
  name: string;
  unit: string;
  pricePaise: number;
}

interface Line {
  serviceId: string;
  quantity: number;
  /** Rupees as typed, so an empty box stays empty while someone edits it. */
  price: string;
}

interface Editing {
  id: string;
  name: string;
  validityDays: number;
  family: string;
  familySize: number | null;
  active: boolean;
  lines: { serviceId: string; quantity: number; linePricePaise: number }[];
  clientsNow: number;
}

const toPaise = (typed: string) => Math.round(Number(typed || 0) * 100);

/**
 * The package builder. Add services with how many and the price of that line; the total is the
 * sum and is never typed. While you type, the server checks the price against the other sizes
 * of the same package and says so if a bigger size costs more than buying the smaller one again.
 */
export function TypeForm({
  services,
  type,
  families,
  done,
}: {
  services: ServiceOption[];
  type?: Editing;
  families: string[];
  done: string;
}) {
  const first = services[0];
  const [name, setName] = useState(type?.name ?? '');
  const [validityDays, setValidityDays] = useState(String(type?.validityDays ?? 60));
  const [family, setFamily] = useState(type?.family ?? '');
  const [familySize, setFamilySize] = useState(type?.familySize ? String(type.familySize) : '');
  const [active, setActive] = useState(type?.active ?? true);
  const [lines, setLines] = useState<Line[]>(
    type?.lines.map((line) => ({
      serviceId: line.serviceId,
      quantity: line.quantity,
      price: String(line.linePricePaise / 100),
    })) ??
      (first
        ? [{ serviceId: first.id, quantity: 6, price: String((first.pricePaise * 6) / 100) }]
        : []),
  );
  const [checked, setChecked] = useState<{ key: string; warning: string | null } | null>(null);
  const { run, pending, problem } = useAct(done);
  const asked = useRef(0);

  const total = lines.reduce((sum, line) => sum + toPaise(line.price), 0);
  const clean = lines.map((line) => ({
    serviceId: line.serviceId,
    quantity: line.quantity,
    linePricePaise: toPaise(line.price),
  }));
  const size = Number(familySize);
  const key = JSON.stringify([family, familySize, clean]);
  /** Only a package that is one size of several has anything to compare with. */
  const comparable = Boolean(family.trim()) && Number.isInteger(size) && size >= 1;
  const warning = comparable && checked?.key === key ? checked.warning : null;

  // The warning, a moment after typing stops. Only packages in a group have sizes to compare.
  useEffect(() => {
    if (!comparable) return;
    const mine = (asked.current += 1);
    const timer = setTimeout(() => {
      void previewTypeAction({
        id: type?.id,
        name: name || 'This package',
        family,
        familySize: size,
        lines: clean,
      }).then((result) => {
        if (mine === asked.current && result.ok) {
          setChecked({ key, warning: result.data?.warning ?? null });
        }
      });
    }, 350);
    return () => {
      clearTimeout(timer);
    };
    // `key` stands for everything the warning depends on; the name only labels it.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- see the line above
  }, [key]);

  const change = (index: number, patch: Partial<Line>) => {
    setLines((now) => now.map((line, at) => (at === index ? { ...line, ...patch } : line)));
  };
  const unused = services.filter((item) => !lines.some((line) => line.serviceId === item.id));

  return (
    <form
      className="form builder"
      onSubmit={(event) => {
        event.preventDefault();
        run(() =>
          saveTypeAction({
            id: type?.id,
            name,
            validityDays: Number(validityDays),
            family: family.trim() || undefined,
            familySize: family.trim() && size ? size : undefined,
            active,
            lines: clean,
          }),
        );
      }}
    >
      <label className="label" htmlFor="type-name">
        Name
      </label>
      <input
        id="type-name"
        value={name}
        onChange={(event) => {
          setName(event.target.value);
        }}
        required
        minLength={3}
        maxLength={80}
        autoComplete="off"
      />

      <span className="label">What is in it</span>
      <ul className="build-lines">
        {lines.map((line, index) => {
          const service = services.find((item) => item.id === line.serviceId);
          const each = line.quantity > 0 ? toPaise(line.price) / line.quantity : 0;
          return (
            <li key={line.serviceId}>
              <select
                aria-label="Service"
                value={line.serviceId}
                onChange={(event) => {
                  change(index, { serviceId: event.target.value });
                }}
              >
                {services
                  .filter(
                    (item) =>
                      item.id === line.serviceId ||
                      !lines.some((other) => other.serviceId === item.id),
                  )
                  .map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.name}
                    </option>
                  ))}
              </select>
              <div className="build-nums">
                <label>
                  <span>How many {service?.unit === 'month' ? 'months' : 'sessions'}</span>
                  <input
                    type="number"
                    min={1}
                    max={500}
                    value={line.quantity}
                    onChange={(event) => {
                      change(index, {
                        quantity: Math.max(1, Math.floor(Number(event.target.value))),
                      });
                    }}
                  />
                </label>
                <label>
                  <span>Price of this line, ₹</span>
                  <input
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={line.price}
                    onChange={(event) => {
                      change(index, { price: event.target.value });
                    }}
                  />
                </label>
                <button
                  type="button"
                  className="round"
                  aria-label={`Remove ${service?.name ?? 'this line'}`}
                  disabled={lines.length === 1}
                  onClick={() => {
                    setLines((now) => now.filter((_, at) => at !== index));
                  }}
                >
                  <Icon name="close" />
                </button>
              </div>
              <p className="note">
                {rupees(Math.round(each))} each
                {service && Math.round(each) !== service.pricePaise
                  ? `. One on its own costs ${rupees(service.pricePaise)}.`
                  : '.'}
              </p>
            </li>
          );
        })}
      </ul>
      {unused[0] ? (
        <button
          type="button"
          className="btn quiet small"
          onClick={() => {
            const next = unused[0];
            if (next)
              setLines((now) => [
                ...now,
                { serviceId: next.id, quantity: 1, price: String(next.pricePaise / 100) },
              ]);
          }}
        >
          <Icon name="plus" />
          Add a service
        </button>
      ) : null}

      <div className="build-total" aria-live="polite">
        <span>Price of the package</span>
        <b>{rupees(total)}</b>
      </div>
      {warning ? (
        <p className="warning">
          <Icon name="warn" />
          <span>{warning}.</span>
        </p>
      ) : null}

      <label className="label" htmlFor="type-days">
        Must be used within, days
      </label>
      <input
        id="type-days"
        type="number"
        min={1}
        max={1100}
        value={validityDays}
        onChange={(event) => {
          setValidityDays(event.target.value);
        }}
        required
      />

      <details className="more-actions" open={Boolean(family)}>
        <summary>Is this one size of several?</summary>
        <p className="note">
          Give every size the same group word and its own size, and the price list will warn when a
          bigger size is not the better deal.
        </p>
        <label className="label" htmlFor="type-family">
          Group
        </label>
        <input
          id="type-family"
          list="type-families"
          value={family}
          onChange={(event) => {
            setFamily(event.target.value);
          }}
          maxLength={40}
          autoComplete="off"
        />
        <datalist id="type-families">
          {families.map((item) => (
            <option key={item} value={item} />
          ))}
        </datalist>
        <label className="label" htmlFor="type-size">
          Size (months, or sessions)
        </label>
        <input
          id="type-size"
          type="number"
          min={1}
          max={500}
          value={familySize}
          onChange={(event) => {
            setFamilySize(event.target.value);
          }}
        />
      </details>

      <label className="check">
        <input
          type="checkbox"
          checked={active}
          onChange={(event) => {
            setActive(event.target.checked);
          }}
        />
        <span>On sale now</span>
      </label>
      {type && type.clientsNow > 0 ? (
        <p className="note">
          {type.clientsNow} {type.clientsNow === 1 ? 'client holds' : 'clients hold'} this package
          now. They keep the price and sessions they bought; only new sales change.
        </p>
      ) : null}

      <button className="btn wide" disabled={pending || lines.length === 0}>
        <Icon name="check" />
        {type ? 'Save changes' : 'Add to the price list'}
      </button>
      <Problem text={problem} />
    </form>
  );
}
