'use client';

import { useState } from 'react';
import type { SettingKind } from '@/modules/settings';
import { changeSettingAction, resetSettingAction } from '@/modules/settings/actions';
import { Problem, useAct } from '@/ui/act';
import { Icon } from '@/ui/icon';

export interface RuleToChange {
  key: string;
  label: string;
  kind: SettingKind;
  /** The value now, as it goes into the box: rupees for money, true or false for yes or no. */
  typed: string | boolean;
  /** What may be typed, in plain words. */
  range: string;
  options: { value: string; label: string }[];
  maxLength: number | null;
  isStart: boolean;
  startWords: string;
}

/**
 * Change one rule. The box suits the rule: a number, rupees, a list to pick from, yes or no, or
 * a few lines of text. The server checks the value with the rule's own check before saving.
 */
export function RuleForm({
  rule,
  changed,
  done,
}: {
  rule: RuleToChange;
  /** Who changed it last and when, in a sentence. */
  changed: string | null;
  done: string;
}) {
  const [text, setText] = useState(typeof rule.typed === 'string' ? rule.typed : '');
  const [yes, setYes] = useState(rule.typed === true);
  const save = useAct(done);
  const reset = useAct(done);
  const pending = save.pending || reset.pending;
  const value = rule.kind === 'yesno' ? yes : text;
  const id = 'rule-value';
  return (
    <form
      className="form set-form"
      onSubmit={(event) => {
        event.preventDefault();
        save.run(() => changeSettingAction(rule.key, value));
      }}
    >
      {rule.kind === 'yesno' ? (
        <fieldset className="choices">
          <legend className="set-legend">{rule.label}</legend>
          {[true, false].map((option) => (
            <label key={String(option)} className={yes === option ? 'choice on' : 'choice'}>
              <input
                type="radio"
                name="rule-yes"
                checked={yes === option}
                onChange={() => {
                  setYes(option);
                }}
              />
              <span className="who">
                <strong>{option ? 'Yes' : 'No'}</strong>
              </span>
            </label>
          ))}
        </fieldset>
      ) : (
        <>
          <label className="set-legend" htmlFor={id}>
            {rule.label}
            {rule.kind === 'money' ? ', in rupees' : ''}
          </label>
          {rule.kind === 'choice' || rule.kind === 'hour' ? (
            <select
              id={id}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
              }}
              aria-describedby="rule-range"
            >
              {rule.options.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          ) : rule.kind === 'text' ? (
            <textarea
              id={id}
              value={text}
              rows={6}
              maxLength={rule.maxLength ?? undefined}
              onChange={(event) => {
                setText(event.target.value);
              }}
              required
              aria-describedby="rule-range"
            />
          ) : (
            <input
              id={id}
              value={text}
              onChange={(event) => {
                setText(event.target.value);
              }}
              inputMode={rule.kind === 'money' ? 'decimal' : 'numeric'}
              maxLength={12}
              required
              autoComplete="off"
              aria-describedby="rule-range"
            />
          )}
        </>
      )}
      <p className="note" id="rule-range">
        {rule.range}
        {rule.kind === 'text' && rule.maxLength
          ? ` ${String(text.length)} of ${String(rule.maxLength)} used.`
          : ''}
      </p>
      <button className="btn wide" disabled={pending}>
        <Icon name="check" />
        Save
      </button>
      <Problem text={save.problem} />

      <div className="set-start">
        {rule.isStart ? (
          <p className="note">This rule is still at its starting value.</p>
        ) : (
          <>
            <p className="label">Starting value</p>
            <p className="set-start-value">{rule.startWords}</p>
            {changed ? <p className="note">{changed}</p> : null}
            <button
              type="button"
              className="btn quiet wide"
              disabled={pending}
              onClick={() => {
                reset.run(() => resetSettingAction(rule.key));
              }}
            >
              Back to the starting value
            </button>
            <Problem text={reset.problem} />
          </>
        )}
      </div>
    </form>
  );
}
