'use client';

import { useEffect, useRef, useState } from 'react';
import { clockOf } from '@/lib/ist';
import type { ClientHit } from '@/modules/clients';
import { addClientAction, findClientsAction } from '@/modules/clients/actions';
import {
  bookingChoicesAction,
  bookVisitAction,
  moveVisitAction,
  type BookingChoices,
} from '@/modules/scheduling/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

interface ServiceOption {
  id: string;
  name: string;
}

interface Props {
  branchId: string;
  services: ServiceOption[];
  today: string;
  lastDay: string;
  /** Where to go when it is done: the page without the panel. */
  done: string;
  preset: {
    day: string;
    serviceId: string;
    staffId?: string;
    startMin?: number;
    client?: { id: string; fullName: string };
  };
  /** Set when an existing visit is being moved: the client and service are fixed. */
  moving?: { appointmentId: string; clientName: string; serviceName: string; note: string };
}

/**
 * The booking form. Only free times are offered, and they are fetched again whenever the
 * service, the day or the client changes. Used for a new booking and for moving a visit.
 */
export function BookForm({ branchId, services, today, lastDay, done, preset, moving }: Props) {
  const [chosen, setChosen] = useState(preset.client ?? null);
  const [typed, setTyped] = useState('');
  const [hits, setHits] = useState<ClientHit[] | null>(null);
  const [adding, setAdding] = useState(false);
  const [phone, setPhone] = useState('');
  const [serviceId, setServiceId] = useState(preset.serviceId);
  const [day, setDay] = useState(preset.day);
  const [staffId, setStaffId] = useState(preset.staffId ?? '');
  const [startMin, setStartMin] = useState<number | ''>(preset.startMin ?? '');
  const [choices, setChoices] = useState<BookingChoices | null>(null);
  const [loadProblem, setLoadProblem] = useState('');
  const { run, pending, problem } = useAct(done);
  const add = useAct();
  const asked = useRef(0);

  // Names, a moment after typing stops.
  useEffect(() => {
    if (chosen || typed.trim().length < 2) return;
    const timer = setTimeout(() => {
      void findClientsAction(typed).then((result) => {
        if (result.ok) setHits(result.data ?? []);
      });
    }, 250);
    return () => {
      clearTimeout(timer);
    };
  }, [typed, chosen]);

  // Free times, whenever what they depend on changes.
  const clientId = chosen?.id;
  const ignore = moving?.appointmentId;
  useEffect(() => {
    if (!serviceId || !day) return;
    const mine = (asked.current += 1);
    void bookingChoicesAction({
      branchId,
      serviceId,
      day,
      clientId,
      ignoreAppointmentId: ignore,
    }).then((result) => {
      if (mine !== asked.current) return;
      if (result.ok && result.data) {
        setChoices(result.data);
        setLoadProblem('');
      } else if (!result.ok) {
        setChoices(null);
        setLoadProblem(result.message);
      }
    });
  }, [branchId, serviceId, day, clientId, ignore]);

  const people = (choices?.people ?? []).filter((person) => person.starts.length > 0);
  const person = people.find((item) => item.staffId === staffId);
  const times = person
    ? person.starts
    : [...new Set(people.flatMap((item) => item.starts))].sort((a, b) => a - b);
  const time = startMin !== '' && times.includes(startMin) ? startMin : (times[0] ?? '');
  const who =
    person ?? (time === '' ? undefined : people.find((item) => item.starts.includes(time)));
  const ready = Boolean((chosen ?? moving) && who && time !== '');

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (!who || time === '') return;
        if (moving) {
          run(() =>
            moveVisitAction({
              appointmentId: moving.appointmentId,
              staffId: who.staffId,
              day,
              startMin: time,
            }),
          );
        } else if (chosen) {
          run(() =>
            bookVisitAction({
              clientId: chosen.id,
              branchId,
              staffId: who.staffId,
              serviceId,
              day,
              startMin: time,
            }),
          );
        }
      }}
    >
      {moving ? (
        <p>
          <strong>{moving.clientName}</strong>, {moving.serviceName.toLowerCase()}. {moving.note}
        </p>
      ) : chosen ? (
        <div className="picked">
          <span>
            <span className="label">Client</span>
            <strong>{chosen.fullName}</strong>
          </span>
          <button
            type="button"
            className="link"
            onClick={() => {
              setChosen(null);
              setTyped('');
              setHits(null);
            }}
          >
            Change
          </button>
        </div>
      ) : adding ? (
        <div className="new-client">
          <label>
            New client&apos;s name
            <input
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
              autoComplete="off"
              required
            />
          </label>
          <label>
            Mobile number, if they gave one
            <input
              value={phone}
              onChange={(event) => {
                setPhone(event.target.value);
              }}
              inputMode="tel"
              autoComplete="off"
              placeholder="10 digits"
            />
          </label>
          <div className="actions">
            <button
              type="button"
              className="btn"
              disabled={add.pending || typed.trim().length < 2}
              onClick={() => {
                add.run(async () => {
                  const result = await addClientAction({ fullName: typed, phone, branchId });
                  if (result.ok && result.data) setChosen(result.data);
                  return result;
                });
              }}
            >
              Add client
            </button>
            <button
              type="button"
              className="btn quiet"
              onClick={() => {
                setAdding(false);
              }}
            >
              Back to search
            </button>
          </div>
          <Problem text={add.problem} />
        </div>
      ) : (
        <div className="find">
          <label>
            Client
            <input
              value={typed}
              onChange={(event) => {
                setTyped(event.target.value);
              }}
              placeholder="Type a name"
              autoComplete="off"
            />
          </label>
          {typed.trim().length >= 2 && hits ? (
            <ul className="hits">
              {hits.map((hit) => (
                <li key={hit.id}>
                  <button
                    type="button"
                    onClick={() => {
                      setChosen({ id: hit.id, fullName: hit.fullName });
                    }}
                  >
                    <strong>{hit.fullName}</strong>
                    {hit.need ? <span>{hit.need}</span> : null}
                  </button>
                </li>
              ))}
              <li>
                <button
                  type="button"
                  onClick={() => {
                    setAdding(true);
                  }}
                >
                  <strong>
                    <Icon name="plus" />
                    Add &ldquo;{typed.trim()}&rdquo; as a new client
                  </strong>
                </button>
              </li>
            </ul>
          ) : null}
        </div>
      )}

      {moving ? null : (
        <label>
          Service
          <select
            value={serviceId}
            onChange={(event) => {
              setServiceId(event.target.value);
              setStaffId('');
            }}
          >
            {services.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label>
        Day
        <input
          type="date"
          value={day}
          min={today}
          max={lastDay}
          onChange={(event) => {
            if (/^\d{4}-\d{2}-\d{2}$/.test(event.target.value)) setDay(event.target.value);
          }}
          required
        />
      </label>
      <label>
        With
        <select
          value={person ? staffId : ''}
          onChange={(event) => {
            setStaffId(event.target.value);
          }}
        >
          <option value="">Anyone who is free</option>
          {people.map((item) => (
            <option key={item.staffId} value={item.staffId}>
              {item.staffName}
            </option>
          ))}
        </select>
      </label>
      <label>
        Time
        <select
          value={time}
          disabled={times.length === 0}
          onChange={(event) => {
            setStartMin(Number(event.target.value));
          }}
        >
          {times.map((minutes) => (
            <option key={minutes} value={minutes}>
              {clockOf(minutes)}
            </option>
          ))}
        </select>
      </label>
      <p className="note" aria-live="polite">
        {choices === null
          ? loadProblem || 'Looking for free times.'
          : times.length === 0
            ? 'No free time on this day. Choose another day or another person.'
            : `Only free times are shown.${who && !person ? ` This one is with ${who.staffName}.` : ''}`}
      </p>
      {choices?.cover && !moving ? <p className="note">{choices.cover}</p> : null}
      <button className="btn wide" disabled={!ready || pending}>
        <Icon name="check" />
        {moving ? 'Move the visit' : 'Book it'}
      </button>
      <Problem text={problem} />
    </form>
  );
}
