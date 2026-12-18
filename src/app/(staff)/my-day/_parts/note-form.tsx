'use client';

import { useState } from 'react';
import type { LaterFill, NoteBody, NoteInput } from '@/modules/care';
import { saveNoteAction } from '@/modules/care/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';
import { PainPick } from './pain-pick';

interface Given {
  exerciseId: string;
  dose: string;
}

/**
 * The session note. A first visit gets one screen: pain, movement, strength, finding, plan, a
 * suggested package and the exercises to do at home. Later visits get three fields, and "Same
 * as last time" fills them from this person's previous note for the client.
 */
export function NoteForm({
  appointmentId,
  kind,
  note,
  same,
  exercises,
  packageTypes,
  given,
  canFinish,
  done,
}: {
  appointmentId: string;
  kind: 'first' | 'later';
  note: { pain: number | null; body: NoteBody } | null;
  same: LaterFill | null;
  exercises: { id: string; name: string }[];
  packageTypes: { id: string; name: string }[];
  given: Given[];
  /** The visit is still open, so the note can also finish it. */
  canFinish: boolean;
  /** Where to go when it is saved: the page without the panel. */
  done: string;
}) {
  const body = note?.body ?? {};
  const [pain, setPain] = useState<number | null>(note?.pain ?? null);
  const [movement, setMovement] = useState(body.movement ?? '');
  const [strength, setStrength] = useState(body.strength ?? '');
  const [finding, setFinding] = useState(body.finding ?? '');
  const [plan, setPlan] = useState(body.plan ?? '');
  const [packageTypeId, setPackageTypeId] = useState(
    packageTypes.some((item) => item.id === body.suggestedPackageId)
      ? (body.suggestedPackageId ?? '')
      : '',
  );
  const [rows, setRows] = useState<Given[]>(given);
  const [whatDone, setWhatDone] = useState(body.done ?? '');
  const [next, setNext] = useState(body.next ?? '');
  const [missing, setMissing] = useState('');
  const { run, pending, problem } = useAct(done);

  const unused = exercises.filter((item) => !rows.some((row) => row.exerciseId === item.id));
  const setRow = (index: number, change: Partial<Given>) => {
    setRows((list) => list.map((row, at) => (at === index ? { ...row, ...change } : row)));
  };

  const save = (finish: boolean) => {
    let input: NoteInput;
    if (kind === 'first') {
      if (!finding.trim() || !plan.trim()) {
        setMissing('Write the finding and the plan first.');
        return;
      }
      if (rows.some((row) => !row.dose.trim())) {
        setMissing('Write the sets and reps for each exercise, or remove it.');
        return;
      }
      input = {
        kind,
        appointmentId,
        pain,
        movement,
        strength,
        finding,
        plan,
        packageTypeId: packageTypeId || null,
        exercises: rows,
      };
    } else {
      if (!whatDone.trim()) {
        setMissing('Write what was done first.');
        return;
      }
      input = { kind, appointmentId, pain, done: whatDone, next };
    }
    setMissing('');
    run(() => saveNoteAction(input, finish));
  };

  return (
    <form
      className="noteform"
      onSubmit={(event) => {
        event.preventDefault();
        save(false);
      }}
    >
      {kind === 'later' && same ? (
        <button
          type="button"
          className="btn quiet"
          onClick={() => {
            setPain(same.pain);
            setWhatDone(same.done);
            setNext(same.next);
          }}
        >
          Same as last time
        </button>
      ) : null}

      <div className="field">
        <span className="field-name">Pain today, out of 10</span>
        <PainPick value={pain} onChange={setPain} label="Pain today from 0 to 10" clearable />
        <p className="note">Tap the number again to leave it empty.</p>
      </div>

      {kind === 'first' ? (
        <>
          <label>
            Movement
            <textarea
              rows={2}
              maxLength={600}
              value={movement}
              onChange={(event) => {
                setMovement(event.target.value);
              }}
            />
          </label>
          <label>
            Strength
            <textarea
              rows={2}
              maxLength={600}
              value={strength}
              onChange={(event) => {
                setStrength(event.target.value);
              }}
            />
          </label>
          <label>
            Finding
            <textarea
              rows={2}
              maxLength={600}
              value={finding}
              onChange={(event) => {
                setFinding(event.target.value);
              }}
            />
          </label>
          <label>
            Plan
            <textarea
              rows={2}
              maxLength={600}
              value={plan}
              onChange={(event) => {
                setPlan(event.target.value);
              }}
            />
          </label>
          <label>
            Suggested package
            <select
              value={packageTypeId}
              onChange={(event) => {
                setPackageTypeId(event.target.value);
              }}
            >
              <option value="">None</option>
              {packageTypes.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </label>

          <div className="field" role="group" aria-label="Exercises to do at home">
            <span className="field-name">Exercises to do at home</span>
            {rows.length === 0 ? <p className="note">None given yet.</p> : null}
            <ul className="given">
              {rows.map((row, index) => (
                <li key={row.exerciseId}>
                  <select
                    aria-label={`Exercise ${index + 1}`}
                    value={row.exerciseId}
                    onChange={(event) => {
                      setRow(index, { exerciseId: event.target.value });
                    }}
                  >
                    {exercises
                      .filter((item) => item.id === row.exerciseId || unused.includes(item))
                      .map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name}
                        </option>
                      ))}
                  </select>
                  <input
                    aria-label={`Sets and reps for exercise ${index + 1}`}
                    placeholder="For example 3 sets of 10, once a day"
                    maxLength={80}
                    value={row.dose}
                    onChange={(event) => {
                      setRow(index, { dose: event.target.value });
                    }}
                  />
                  <button
                    type="button"
                    className="link"
                    onClick={() => {
                      setRows((list) => list.filter((_, at) => at !== index));
                    }}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
            {unused[0] && rows.length < 12 ? (
              <button
                type="button"
                className="btn small"
                onClick={() => {
                  const first = unused[0];
                  if (first) setRows((list) => [...list, { exerciseId: first.id, dose: '' }]);
                }}
              >
                <Icon name="plus" />
                Add an exercise
              </button>
            ) : null}
          </div>
        </>
      ) : (
        <>
          <label>
            What was done
            <textarea
              rows={3}
              maxLength={600}
              value={whatDone}
              onChange={(event) => {
                setWhatDone(event.target.value);
              }}
            />
          </label>
          <label>
            Next visit
            <textarea
              rows={2}
              maxLength={600}
              value={next}
              onChange={(event) => {
                setNext(event.target.value);
              }}
            />
          </label>
        </>
      )}

      <Problem text={missing || problem} />
      <div className="actions">
        {canFinish ? (
          <button
            type="button"
            className="btn"
            disabled={pending}
            onClick={() => {
              save(true);
            }}
          >
            <Icon name="check" />
            Save and finish
          </button>
        ) : null}
        <button className={canFinish ? 'btn quiet' : 'btn'} disabled={pending}>
          Save note
        </button>
      </div>
      {canFinish ? (
        <p className="note">Finishing uses one session when the visit is from a package.</p>
      ) : null}
    </form>
  );
}
