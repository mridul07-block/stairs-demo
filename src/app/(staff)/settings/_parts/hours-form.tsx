'use client';

import { useRef, useState } from 'react';
import { saveHoursAction } from '@/modules/org/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

interface Row {
  /** Only to tell the rows apart on screen. */
  id: number;
  weekday: number;
  branchId: string;
  /** Clock times as the time boxes hold them, for example "09:30". */
  from: string;
  to: string;
}

/**
 * One person's working week: for each day, the stretches they work and at which branch. A day
 * with nothing is a day off. Saving replaces the whole week.
 */
export function HoursForm({
  staffId,
  days,
  branches,
  firstBranchId,
  stretches,
  done,
}: {
  staffId: string;
  /** The days of the week in the order shown, Monday first. */
  days: { weekday: number; name: string }[];
  /** The branches this person works at. */
  branches: { id: string; name: string }[];
  /** The branch a new stretch starts with. */
  firstBranchId?: string;
  stretches: Omit<Row, 'id'>[];
  done: string;
}) {
  const nextId = useRef(stretches.length);
  const [rows, setRows] = useState<Row[]>(() =>
    stretches.map((stretch, index) => ({ ...stretch, id: index })),
  );
  const { run, pending, problem } = useAct(done);
  const homeBranch =
    branches.find((item) => item.id === firstBranchId)?.id ?? branches[0]?.id ?? '';
  const newId = () => {
    nextId.current += 1;
    return nextId.current;
  };
  const change = (id: number, patch: Partial<Row>) => {
    setRows((now) => now.map((row) => (row.id === id ? { ...row, ...patch } : row)));
  };
  const first = days[0];
  const firstRows = first ? rows.filter((row) => row.weekday === first.weekday) : [];
  /** Monday's hours on every other working day; Sunday is left as it is. */
  const copyFirst = () => {
    if (!first) return;
    const others = days.slice(1, 6).map((day) => day.weekday);
    setRows((now) => [
      ...now.filter((row) => !others.includes(row.weekday)),
      ...others.flatMap((weekday) => firstRows.map((row) => ({ ...row, weekday, id: newId() }))),
    ]);
  };

  if (branches.length === 0) {
    return (
      <p className="note">
        This person is not linked to a branch yet. Tick a branch for them under &quot;Team&quot;
        first, then set their hours here.
      </p>
    );
  }
  return (
    <form
      className="form set-form"
      onSubmit={(event) => {
        event.preventDefault();
        run(() =>
          saveHoursAction({
            staffId,
            hours: rows.map(({ weekday, branchId, from, to }) => ({ weekday, branchId, from, to })),
          }),
        );
      }}
    >
      <ul className="week">
        {days.map((day) => {
          const mine = rows.filter((row) => row.weekday === day.weekday);
          return (
            <li key={day.weekday}>
              <div className="week-day">
                <strong>{day.name}</strong>
                {mine.length === 0 ? <span>Day off</span> : null}
              </div>
              {mine.map((row) => (
                <div className="week-row" key={row.id}>
                  {branches.length > 1 ? (
                    <select
                      aria-label={`${day.name}, branch`}
                      value={row.branchId}
                      onChange={(event) => {
                        change(row.id, { branchId: event.target.value });
                      }}
                    >
                      {branches.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                    </select>
                  ) : null}
                  <div className="week-times">
                    <label>
                      <span>Starts</span>
                      <input
                        type="time"
                        value={row.from}
                        required
                        onChange={(event) => {
                          change(row.id, { from: event.target.value });
                        }}
                      />
                    </label>
                    <label>
                      <span>Finishes</span>
                      <input
                        type="time"
                        value={row.to}
                        required
                        onChange={(event) => {
                          change(row.id, { to: event.target.value });
                        }}
                      />
                    </label>
                    <button
                      type="button"
                      className="round"
                      aria-label={`Remove these hours on ${day.name}`}
                      onClick={() => {
                        setRows((now) => now.filter((item) => item.id !== row.id));
                      }}
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                className="btn quiet small"
                onClick={() => {
                  const last = mine.at(-1);
                  setRows((now) => [
                    ...now,
                    {
                      id: newId(),
                      weekday: day.weekday,
                      branchId: last?.branchId ?? homeBranch,
                      // A second stretch starts where the first one ended.
                      from: last?.to ?? '09:00',
                      to: last ? '' : '18:00',
                    },
                  ]);
                }}
              >
                <Icon name="plus" />
                {mine.length === 0 ? `Add hours on ${day.name}` : 'Add another stretch'}
              </button>
              {day === first && firstRows.length > 0 && days.length > 1 ? (
                <button type="button" className="btn quiet small" onClick={copyFirst}>
                  Use these hours {days[1]?.name} to {days[5]?.name}
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      <p className="note">
        The calendar and the booking forms offer only times inside these hours, from the moment you
        save. If booked visits would fall outside the new hours, you are told how many and nothing
        is changed.
      </p>
      <button className="btn wide" disabled={pending}>
        <Icon name="check" />
        Save the week
      </button>
      <Problem text={problem} />
    </form>
  );
}
