'use client';

import { useState } from 'react';
import type { Option } from '@/modules/messaging';
import { Icon } from '@/ui/icon';

export interface FormStep {
  screen: string;
  data: Record<string, unknown>;
}

const TITLES: Record<string, string> = {
  WHAT: 'Book a visit',
  WHEN: 'Pick a day and time',
  WHO: 'Who would you like to see?',
  CONFIRM: 'Check and confirm',
  PICK: 'Change or cancel',
  CANCEL: 'Cancel this visit?',
  MOVE_CONFIRM: 'Check and confirm',
};

const text = (value: unknown): string => (typeof value === 'string' ? value : '');
const options = (value: unknown): Option[] => (Array.isArray(value) ? (value as Option[]) : []);

function Choices({
  name,
  legend,
  items,
  value,
  onPick,
}: {
  name: string;
  legend: string;
  items: Option[];
  value: string;
  onPick: (id: string) => void;
}) {
  return (
    <fieldset className="wf-choices">
      <legend>{legend}</legend>
      {items.map((item) => (
        <label key={item.id} className="wf-choice">
          <input
            type="radio"
            name={name}
            checked={value === item.id}
            onChange={() => {
              onPick(item.id);
            }}
          />
          <span>
            <strong>{item.title}</strong>
            {item.description ? <small>{item.description}</small> : null}
          </span>
        </label>
      ))}
    </fieldset>
  );
}

/**
 * One screen of a WhatsApp form, drawn from what our server answered. The real form on a phone
 * shows the same fields from the same answers; this is its stand-in on the test phone.
 */
export function FormScreen({
  step,
  busy,
  canGoBack,
  onSend,
  onBack,
  onClose,
}: {
  step: FormStep;
  busy: boolean;
  canGoBack: boolean;
  onSend: (data: Record<string, unknown>) => void;
  onBack: () => void;
  onClose: () => void;
}) {
  const { data } = step;
  const [service, setService] = useState(text(data.service));
  const [name, setName] = useState(text(data.name));
  const [time, setTime] = useState('');
  const [person, setPerson] = useState(text(data.person));
  const [visit, setVisit] = useState(text(data.visit));
  const [doing, setDoing] = useState(text(data.doing) || 'move');
  const error = data.has_error === true ? text(data.error) : '';

  let body: React.ReactNode = null;
  let action: { label: string; payload: Record<string, unknown>; off?: boolean } | null = null;

  if (step.screen === 'WHAT') {
    body = (
      <>
        <label className="label" htmlFor="wf-branch">
          Branch
        </label>
        <select
          id="wf-branch"
          value={text(data.branch)}
          disabled={busy}
          onChange={(event) => {
            onSend({ trigger: 'branch', branch: event.target.value });
          }}
        >
          {options(data.branches).map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
        <Choices
          name="wf-service"
          legend="What would you like to book?"
          items={options(data.services)}
          value={service}
          onPick={setService}
        />
        {data.ask_name === true ? (
          <>
            <label className="label" htmlFor="wf-name">
              Your name
            </label>
            <input
              id="wf-name"
              value={name}
              maxLength={80}
              autoComplete="off"
              onChange={(event) => {
                setName(event.target.value);
              }}
            />
          </>
        ) : null}
      </>
    );
    action = { label: 'Continue', payload: { branch: data.branch, service, name }, off: !service };
  } else if (step.screen === 'WHEN') {
    const times = options(data.times);
    body = (
      <>
        <p className="wf-heading">{text(data.heading)}</p>
        <label className="label" htmlFor="wf-day">
          Day
        </label>
        <select
          id="wf-day"
          value={text(data.day)}
          disabled={busy}
          onChange={(event) => {
            onSend({ trigger: 'day', day: event.target.value });
          }}
        >
          {options(data.days).map((item) => (
            <option key={item.id} value={item.id}>
              {item.title}
            </option>
          ))}
        </select>
        {data.has_times === true ? (
          <fieldset className="wf-times">
            <legend>Time</legend>
            {times.map((item) => (
              <button
                key={item.id}
                type="button"
                aria-pressed={time === item.id}
                onClick={() => {
                  setTime(item.id);
                }}
              >
                {item.title}
              </button>
            ))}
          </fieldset>
        ) : (
          <p className="note">{text(data.none_note)}</p>
        )}
      </>
    );
    action = { label: 'Continue', payload: { day: data.day, time }, off: !time };
  } else if (step.screen === 'WHO') {
    body = (
      <>
        <p className="wf-heading">{text(data.heading)}</p>
        <Choices
          name="wf-person"
          legend="With"
          items={options(data.people)}
          value={person}
          onPick={setPerson}
        />
      </>
    );
    action = { label: 'Continue', payload: { person }, off: !person };
  } else if (step.screen === 'CONFIRM') {
    body = (
      <ul className="wf-lines">
        <li>
          <strong>{text(data.what)}</strong>
        </li>
        <li>{text(data.when)}</li>
        <li>{text(data.who)}</li>
        <li>{text(data.where)}</li>
        <li>{text(data.pay)}</li>
        <li className="wf-rule">{text(data.rule)}</li>
      </ul>
    );
    action = { label: 'Confirm booking', payload: {} };
  } else if (step.screen === 'PICK') {
    const visits = options(data.visits);
    const any = data.has_visits === true;
    body = any ? (
      <>
        <Choices
          name="wf-visit"
          legend="Which visit?"
          items={visits}
          value={visit}
          onPick={setVisit}
        />
        <Choices
          name="wf-doing"
          legend="What would you like to do?"
          items={options(data.doings)}
          value={doing}
          onPick={setDoing}
        />
      </>
    ) : (
      <p className="note">{text(data.none_note)}</p>
    );
    action = any ? { label: 'Continue', payload: { visit, doing }, off: !visit } : null;
  } else if (step.screen === 'CANCEL') {
    body = (
      <ul className="wf-lines">
        <li>
          <strong>{text(data.summary)}</strong>
        </li>
        <li className={data.late === true ? 'wf-late' : undefined}>
          {data.late === true ? <Icon name="warn" /> : null}
          {text(data.cost)}
        </li>
      </ul>
    );
    action = { label: 'Cancel this visit', payload: {} };
  } else if (step.screen === 'MOVE_CONFIRM') {
    body = (
      <ul className="wf-lines">
        <li>
          <strong>{text(data.what)}</strong>
        </li>
        <li>{text(data.was)}</li>
        <li>
          <strong>{text(data.becomes)}</strong>
        </li>
        <li className={data.late === true ? 'wf-late' : undefined}>
          {data.late === true ? <Icon name="warn" /> : null}
          {text(data.cost)}
        </li>
      </ul>
    );
    action = { label: 'Move my visit', payload: {} };
  }

  const send = action;
  return (
    <div className="wf" role="dialog" aria-modal="true" aria-label={TITLES[step.screen] ?? 'Form'}>
      <header className="wf-top">
        {canGoBack ? (
          <button type="button" className="icon-btn" onClick={onBack} aria-label="Back">
            <Icon name="prev" />
          </button>
        ) : (
          <button type="button" className="icon-btn" onClick={onClose} aria-label="Close the form">
            <Icon name="close" />
          </button>
        )}
        <h2>{TITLES[step.screen] ?? 'Form'}</h2>
      </header>
      <form
        className="wf-body"
        onSubmit={(event) => {
          event.preventDefault();
          if (send && !send.off) onSend(send.payload);
        }}
      >
        {error ? (
          <p className="field-error" role="alert">
            <Icon name="warn" />
            <span>{error}</span>
          </p>
        ) : null}
        {body}
        {send ? (
          <button className="btn wide" disabled={busy || send.off}>
            {send.label}
          </button>
        ) : (
          <button type="button" className="btn wide quiet" onClick={onClose}>
            Close
          </button>
        )}
      </form>
    </div>
  );
}
