'use client';

import { useState, useTransition } from 'react';
import { PainPick } from '@/app/(staff)/my-day/_parts/pain-pick';
import { clockOf, longDay } from '@/lib/ist';
import type { BodyArea, IntakeStart } from '@/modules/care';
import { submitIntakeAction } from '@/modules/care/actions';
import { Problem } from '@/ui/act';
import { BodyPicture } from '@/ui/body-picture';

function toggled(list: readonly string[], item: string): string[] {
  return list.includes(item) ? list.filter((other) => other !== item) : [...list, item];
}

/**
 * The short form a client fills in before their first visit: one scrolling page, eight
 * questions, big things to tap. The lists of choices arrive as values from the server. When it
 * is saved the link is used up, so the thank-you is shown from here and the page is not asked
 * for again.
 */
export function IntakeForm({
  token,
  firstName,
  areas,
  sinceChoices,
  worseChoices,
  signs,
  consentLine,
}: {
  token: string;
  firstName: string;
  areas: readonly BodyArea[];
  sinceChoices: readonly string[];
  worseChoices: readonly string[];
  signs: readonly { key: string; ask: string }[];
  consentLine: string;
}) {
  const [marked, setMarked] = useState<string[]>([]);
  const [since, setSince] = useState('');
  const [pain, setPain] = useState<number | null>(null);
  const [worse, setWorse] = useState<string[]>([]);
  const [worseOther, setWorseOther] = useState('');
  const [history, setHistory] = useState('');
  const [answers, setAnswers] = useState<Record<string, boolean>>({});
  const [goal, setGoal] = useState('');
  const [consent, setConsent] = useState(false);
  const [problem, setProblem] = useState('');
  const [thanks, setThanks] = useState<IntakeStart | null>(null);
  const [pending, startTransition] = useTransition();

  if (thanks) {
    const next = thanks.nextVisit;
    return (
      <section className="panel cp-thanks" role="status">
        <h1>Thank you{thanks.firstName ? `, ${thanks.firstName}` : ''}</h1>
        <p>Your answers are saved. Your physio will read this before your visit.</p>
        {next ? (
          <p>
            Your next visit is on{' '}
            <strong>
              {longDay(next.day)} at {clockOf(next.startMin)}
            </strong>
            , at {next.branchName}.
          </p>
        ) : (
          <p>No visit is booked yet. The front desk can book one for you.</p>
        )}
        <p className="note">You can close this page now.</p>
      </section>
    );
  }

  const send = () => {
    const missing = [
      marked.length === 0 ? 'where it hurts' : '',
      since ? '' : 'how long it has been',
      pain === null ? 'the pain number' : '',
      signs.some((sign) => answers[sign.key] === undefined) ? 'each yes or no question' : '',
      goal.trim() ? '' : 'what you want to get back to',
      consent ? '' : 'the tick box at the end',
    ].filter(Boolean);
    if (missing.length > 0 || pain === null) {
      setProblem(`Still needed: ${missing.join(', ')}.`);
      return;
    }
    setProblem('');
    startTransition(async () => {
      const result = await submitIntakeAction(token, {
        areas: marked,
        since,
        pain,
        worse,
        worseOther,
        history,
        signs: answers,
        goal,
        consent,
      });
      if (!result.ok) {
        setProblem(result.message);
        return;
      }
      setThanks(result.data ?? { firstName, nextVisit: null });
      window.scrollTo(0, 0);
    });
  };

  return (
    <form
      className="intake"
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        send();
      }}
    >
      <header className="head">
        <div>
          <h1>Before your visit</h1>
          <p>
            Hello {firstName}. Eight short questions, about two minutes. Your answers go only to the
            people who look after you.
          </p>
        </div>
      </header>

      <section className="panel q" role="group" aria-labelledby="q-where">
        <h2 id="q-where">1. Where does it hurt?</h2>
        <p className="note">
          Tap the picture, or tick the list below it. Mark as many as you need.
        </p>
        <BodyPicture
          areas={areas}
          selected={marked}
          onToggle={(key) => {
            setMarked((list) => toggled(list, key));
          }}
        />
        <div className="ticks">
          {areas.map((area) => (
            <label key={area.key} className="tick">
              <input
                type="checkbox"
                checked={marked.includes(area.key)}
                onChange={() => {
                  setMarked((list) => toggled(list, area.key));
                }}
              />
              <span>{area.label}</span>
            </label>
          ))}
        </div>
      </section>

      <section className="panel q" role="group" aria-labelledby="q-since">
        <h2 id="q-since">2. How long has it been like this?</h2>
        <div className="chips">
          {sinceChoices.map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={since === choice}
              onClick={() => {
                setSince(choice);
              }}
            >
              {choice}
            </button>
          ))}
        </div>
      </section>

      <section className="panel q" role="group" aria-labelledby="q-pain">
        <h2 id="q-pain">3. How strong is the pain at its worst?</h2>
        <p className="note">0 is no pain. 10 is the worst you can imagine.</p>
        <PainPick value={pain} onChange={setPain} label="Pain from 0 to 10" />
      </section>

      <section className="panel q" role="group" aria-labelledby="q-worse">
        <h2 id="q-worse">4. What makes it worse?</h2>
        <p className="note">Choose any that fit. You can leave this empty.</p>
        <div className="chips">
          {worseChoices.map((choice) => (
            <button
              key={choice}
              type="button"
              aria-pressed={worse.includes(choice)}
              onClick={() => {
                setWorse((list) => toggled(list, choice));
              }}
            >
              {choice}
            </button>
          ))}
        </div>
        <label>
          Something else
          <input
            value={worseOther}
            maxLength={120}
            onChange={(event) => {
              setWorseOther(event.target.value);
            }}
          />
        </label>
      </section>

      <section className="panel q">
        <h2>
          <label htmlFor="q-history">5. Any past surgery or health conditions?</label>
        </h2>
        <p className="note">
          For example an operation, diabetes, or medicine you take. Leave empty if none.
        </p>
        <textarea
          id="q-history"
          rows={3}
          maxLength={600}
          value={history}
          onChange={(event) => {
            setHistory(event.target.value);
          }}
        />
      </section>

      <section className="panel q">
        <h2>6. A few quick checks</h2>
        <p className="note">Please answer yes or no to each one.</p>
        <ul className="yesno">
          {signs.map((sign) => (
            <li key={sign.key}>
              <p>{sign.ask}</p>
              <div className="chips" role="group" aria-label={sign.ask}>
                {[true, false].map((value) => (
                  <button
                    key={String(value)}
                    type="button"
                    aria-pressed={answers[sign.key] === value}
                    onClick={() => {
                      setAnswers((all) => ({ ...all, [sign.key]: value }));
                    }}
                  >
                    {value ? 'Yes' : 'No'}
                  </button>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="panel q">
        <h2>
          <label htmlFor="q-goal">7. What do you want to get back to?</label>
        </h2>
        <p className="note">For example running 5 km, or working a full day without pain.</p>
        <input
          id="q-goal"
          value={goal}
          maxLength={200}
          onChange={(event) => {
            setGoal(event.target.value);
          }}
        />
      </section>

      <section className="panel q">
        <h2>8. Your agreement</h2>
        <label className="tick">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => {
              setConsent(event.target.checked);
            }}
          />
          <span>{consentLine}</span>
        </label>
        <Problem text={problem} />
        <button className="btn wide" disabled={pending}>
          {pending ? 'Sending' : 'Send my answers'}
        </button>
      </section>
    </form>
  );
}
