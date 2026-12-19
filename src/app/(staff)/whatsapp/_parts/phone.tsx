'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useRef, useState, useTransition } from 'react';
import type { Outgoing, PhoneChat, PhoneMessage } from '@/modules/messaging';
import { phoneFormAction, phoneSendAction } from '@/modules/messaging/actions';
import { Face } from '@/ui/face';
import { Icon } from '@/ui/icon';
import { WaText } from '@/ui/wa-text';
import { FormScreen, type FormStep } from './form';

type Said = { type: 'text'; text: string } | { type: 'button' | 'list'; id: string; title: string };

function clockOf(at: string): string {
  return new Intl.DateTimeFormat('en-IN', {
    timeZone: 'Asia/Kolkata',
    hour: 'numeric',
    minute: '2-digit',
  }).format(new Date(at));
}

/** The words of a message, with any web address in them made into a link, as a phone does. */
/** What sits under one of our messages: its buttons, its list, its form button or its map pin. */
function Extras({
  sent,
  live,
  busy,
  onSay,
  onForm,
}: {
  sent: Outgoing;
  live: boolean;
  busy: boolean;
  onSay: (said: Said) => void;
  onForm: (token: string) => void;
}) {
  if (sent.kind === 'buttons') {
    return (
      <div className="wp-buttons">
        {sent.buttons.map((button) => (
          <button
            key={button.id}
            type="button"
            disabled={!live || busy}
            onClick={() => {
              onSay({ type: 'button', id: button.id, title: button.title });
            }}
          >
            {button.title}
          </button>
        ))}
      </div>
    );
  }
  if (sent.kind === 'list') {
    return (
      <details className="wp-list" open={live}>
        <summary>{sent.button}</summary>
        {sent.rows.map((row) => (
          <button
            key={row.id}
            type="button"
            disabled={!live || busy}
            onClick={() => {
              onSay({ type: 'list', id: row.id, title: row.title });
            }}
          >
            <strong>{row.title}</strong>
            {row.description ? <small>{row.description}</small> : null}
          </button>
        ))}
      </details>
    );
  }
  if (sent.kind === 'form') {
    const token = sent.token;
    return (
      <div className="wp-buttons">
        <button
          type="button"
          disabled={!live || busy || !token}
          onClick={() => {
            if (token) onForm(token);
          }}
        >
          <Icon name="calendar" />
          {sent.cta}
        </button>
      </div>
    );
  }
  if (sent.kind === 'location') {
    return (
      <a
        className="wp-place"
        href={`https://www.google.com/maps?q=${String(sent.latitude)},${String(sent.longitude)}`}
        target="_blank"
        rel="noopener noreferrer"
      >
        <Icon name="pin" />
        <span>
          <strong>{sent.name}</strong>
          <small>{sent.address}</small>
          <small>Open in Maps</small>
        </span>
      </a>
    );
  }
  return null;
}

function Bubble({
  message,
  live,
  busy,
  onSay,
  onForm,
  linksHere,
}: {
  message: PhoneMessage;
  live: boolean;
  busy: boolean;
  onSay: (said: Said) => void;
  onForm: (token: string) => void;
  linksHere: boolean;
}) {
  const mine = message.direction === 'in';
  const sent = message.sent;
  const caption = mine
    ? null
    : message.byStaff
      ? 'From the team'
      : sent?.kind === 'template'
        ? 'Sent on its own'
        : null;
  return (
    <li className={mine ? 'wp-msg mine' : 'wp-msg'}>
      {sent?.kind === 'location' ? null : (
        <p className="wp-bubble">
          {caption ? <small className="wp-caption">{caption}</small> : null}
          <span>
            <WaText
              text={sent && 'body' in sent ? sent.body : message.body}
              linkClass="wp-link"
              sameFrame={linksHere}
            />
          </span>
          <time dateTime={message.at}>{clockOf(message.at)}</time>
        </p>
      )}
      {sent ? <Extras sent={sent} live={live} busy={busy} onSay={onSay} onForm={onForm} /> : null}
    </li>
  );
}

/**
 * The test phone: a stand-in for one person's WhatsApp. Typing and pressing here goes through the
 * same code a real message does, and nothing leaves this app.
 */
export function Phone({
  chat,
  firstWords,
  linksHere = false,
}: {
  chat: PhoneChat;
  firstWords: string;
  /** In the demo showcase a link opens inside the phone, as it would on a real one. */
  linksHere?: boolean;
}) {
  const router = useRouter();
  const [draft, setDraft] = useState(firstWords);
  const [problem, setProblem] = useState('');
  const [busy, startTransition] = useTransition();
  const [form, setForm] = useState<{ token: string; steps: FormStep[]; turn: number } | null>(null);
  const list = useRef<HTMLOListElement>(null);
  const count = chat.messages.length;

  // Keep the newest message in view, as a chat does.
  useEffect(() => {
    const element = list.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [count, busy]);

  // A reply typed by staff on another screen shows up here by itself.
  useEffect(() => {
    const timer = setInterval(() => {
      if (document.visibilityState === 'visible') router.refresh();
    }, 5000);
    return () => {
      clearInterval(timer);
    };
  }, [router]);

  const say = (said: Said) => {
    setProblem('');
    startTransition(async () => {
      const result = await phoneSendAction(chat.as, said);
      if (!result.ok) setProblem(result.message);
      router.refresh();
    });
  };

  const exchange = (
    token: string,
    action: 'INIT' | 'data_exchange' | 'BACK',
    screen: string | undefined,
    data: Record<string, unknown>,
  ) => {
    setProblem('');
    startTransition(async () => {
      const result = await phoneFormAction(token, action, screen, data);
      if (!result.ok || !result.data) {
        setForm(null);
        setProblem(result.ok ? 'The form did not answer.' : result.message);
        return;
      }
      const answer = result.data;
      if (!answer.ok) {
        setForm(null);
        setProblem('That form has ended. Ask again in the chat and a new one opens.');
        return;
      }
      if (answer.done) {
        setForm(null);
        router.refresh();
        return;
      }
      const step = { screen: answer.screen, data: answer.data };
      setForm((before) => {
        const steps = before?.token === token ? before.steps : [];
        const last = steps.at(-1);
        // The same screen again (another day, another branch, or a problem) replaces itself.
        const kept = last?.screen === step.screen ? steps.slice(0, -1) : steps;
        return { token, steps: [...kept, step], turn: (before?.turn ?? 0) + 1 };
      });
    });
  };

  const step = form?.steps.at(-1);
  return (
    <section className="wp" aria-label={`Test phone, as ${chat.name}`}>
      <header className="wp-top">
        <Face name="STAIRS" />
        <div>
          <strong>STAIRS Physiotherapy &amp; Fitness</strong>
          <small>Test phone, as {chat.name}. Nothing is sent to WhatsApp.</small>
        </div>
      </header>
      <ol className="wp-chat" ref={list} aria-label="Messages, oldest first" aria-live="polite">
        {count === 0 ? (
          <li className="wp-empty">Type a message below to start, as this person would.</li>
        ) : null}
        {chat.messages.map((message, index) => (
          <Bubble
            key={message.id}
            message={message}
            live={index === count - 1}
            busy={busy}
            onSay={say}
            onForm={(token) => {
              exchange(token, 'INIT', undefined, {});
            }}
            linksHere={linksHere}
          />
        ))}
        {busy && !form ? <li className="wp-typing">…</li> : null}
      </ol>
      {problem ? (
        <p className="field-error wp-problem" role="alert">
          <Icon name="warn" />
          <span>{problem}</span>
        </p>
      ) : null}
      <form
        className="wp-type"
        onSubmit={(event) => {
          event.preventDefault();
          const text = draft.trim();
          if (!text || busy) return;
          setDraft('');
          say({ type: 'text', text });
        }}
      >
        <label className="sr" htmlFor="wp-draft">
          Message
        </label>
        <input
          id="wp-draft"
          value={draft}
          maxLength={1000}
          placeholder="Type a message"
          autoComplete="off"
          onChange={(event) => {
            setDraft(event.target.value);
          }}
        />
        <button className="btn" disabled={busy || draft.trim().length === 0} aria-label="Send">
          <Icon name="send" />
        </button>
      </form>
      {form && step ? (
        <FormScreen
          key={`${step.screen}.${String(form.turn)}`}
          step={step}
          busy={busy}
          canGoBack={form.steps.length > 1}
          onSend={(data) => {
            exchange(form.token, 'data_exchange', step.screen, data);
          }}
          onBack={() => {
            const steps = form.steps.slice(0, -1);
            setForm({ ...form, steps, turn: form.turn + 1 });
            // As on a real phone, going back to the day and time screen fetches fresh times.
            if (steps.at(-1)?.screen === 'WHEN') exchange(form.token, 'BACK', 'WHEN', {});
          }}
          onClose={() => {
            setForm(null);
          }}
        />
      ) : null}
    </section>
  );
}
