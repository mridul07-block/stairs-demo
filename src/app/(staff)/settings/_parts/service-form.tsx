'use client';

import { useState } from 'react';
import { saveServiceAction } from '@/modules/org/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

/** Change the price of one, typed in rupees, and how long a session lasts. */
export function ServiceForm({
  service,
  done,
}: {
  /** The price is rupees as text and the length is minutes as text, as they are typed. */
  service: { id: string; unit: string; bookable: boolean; price: string; minutes: string };
  done: string;
}) {
  const [price, setPrice] = useState(service.price);
  const [minutes, setMinutes] = useState(service.minutes);
  const { run, pending, problem } = useAct(done);
  return (
    <form
      className="form set-form"
      onSubmit={(event) => {
        event.preventDefault();
        run(() => saveServiceAction({ id: service.id, price, minutes }));
      }}
    >
      <label className="label" htmlFor="service-price">
        Price of one {service.unit}, in rupees
      </label>
      <input
        id="service-price"
        value={price}
        onChange={(event) => {
          setPrice(event.target.value);
        }}
        inputMode="decimal"
        maxLength={12}
        required
        autoComplete="off"
        aria-describedby="service-price-note"
      />
      <p className="note" id="service-price-note">
        From ₹0 to ₹1,00,000. New bookings use the new price. Visits already booked keep the price
        they were booked at.
      </p>
      {service.bookable ? (
        <>
          <label className="label" htmlFor="service-minutes">
            Length of one session, in minutes
          </label>
          <input
            id="service-minutes"
            value={minutes}
            onChange={(event) => {
              setMinutes(event.target.value);
            }}
            inputMode="numeric"
            maxLength={3}
            required
            autoComplete="off"
            aria-describedby="service-minutes-note"
          />
          <p className="note" id="service-minutes-note">
            From 5 to 480 minutes, in steps of 5. The calendar offers times that fit the new length.
            Visits already booked keep the time they were booked for.
          </p>
        </>
      ) : (
        <p className="note">
          This is a plan that runs by the calendar, so it has no length to set.
        </p>
      )}
      <button className="btn wide" disabled={pending}>
        <Icon name="check" />
        Save
      </button>
      <Problem text={problem} />
    </form>
  );
}
