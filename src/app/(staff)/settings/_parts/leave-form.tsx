'use client';

import { useState } from 'react';
import { addLeaveAction } from '@/modules/org/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

/**
 * Add time off for one person: whole days, or part of a day. Those times are no longer offered
 * in the calendar or on WhatsApp.
 */
export function LeaveForm({
  staffId,
  today,
  done,
}: {
  staffId: string;
  /** Today in India, as YYYY-MM-DD: nothing earlier can be chosen. */
  today: string;
  done: string;
}) {
  const [firstDay, setFirstDay] = useState(today);
  const [lastDay, setLastDay] = useState(today);
  const [partDay, setPartDay] = useState(false);
  const [from, setFrom] = useState('09:00');
  const [to, setTo] = useState('13:00');
  const [reason, setReason] = useState('');
  const { run, pending, problem } = useAct(done);
  return (
    <form
      className="form set-form"
      onSubmit={(event) => {
        event.preventDefault();
        run(() =>
          addLeaveAction({
            staffId,
            firstDay,
            lastDay,
            from: partDay ? from : '',
            to: partDay ? to : '',
            reason,
          }),
        );
      }}
    >
      <div className="set-pair">
        <label>
          <span>First day off</span>
          <input
            type="date"
            value={firstDay}
            min={today}
            required
            onChange={(event) => {
              const next = event.target.value;
              setFirstDay(next);
              // The last day follows when the first moves past it.
              if (next > lastDay) setLastDay(next);
            }}
          />
        </label>
        <label>
          <span>Last day off</span>
          <input
            type="date"
            value={lastDay}
            min={firstDay}
            required
            onChange={(event) => {
              setLastDay(event.target.value);
            }}
          />
        </label>
      </div>
      <label className="check">
        <input
          type="checkbox"
          checked={partDay}
          onChange={(event) => {
            setPartDay(event.target.checked);
          }}
        />
        <span>Only part of the day</span>
      </label>
      {partDay ? (
        <div className="set-pair">
          <label>
            <span>From, on the first day</span>
            <input
              type="time"
              value={from}
              required
              onChange={(event) => {
                setFrom(event.target.value);
              }}
            />
          </label>
          <label>
            <span>Until, on the last day</span>
            <input
              type="time"
              value={to}
              required
              onChange={(event) => {
                setTo(event.target.value);
              }}
            />
          </label>
        </div>
      ) : null}
      <label className="label" htmlFor="leave-reason">
        Reason, if you want to note one
      </label>
      <input
        id="leave-reason"
        value={reason}
        onChange={(event) => {
          setReason(event.target.value);
        }}
        maxLength={120}
        placeholder="For example: annual leave, a course"
        autoComplete="off"
      />
      <p className="note">
        Booked visits are never cancelled for you. If any fall inside this time off, you are told
        how many and nothing is saved until they are moved in the Calendar.
      </p>
      <button className="btn wide" disabled={pending}>
        <Icon name="check" />
        Add time off
      </button>
      <Problem text={problem} />
    </form>
  );
}
