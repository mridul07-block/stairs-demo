'use client';

import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState, useTransition, type ReactNode } from 'react';
import {
  phoneAsClientAction,
  phoneAsOwnerAction,
  phoneNewAction,
} from '@/modules/messaging/actions';
import { Icon } from '@/ui/icon';
import { ALL_MESSAGES, ANSWERS, SCENES, type DemoContext, type Scene } from './scenes';

/** The width the real screens are drawn at, then scaled down to fit. */
const SCREEN_WIDTH = 1280;
const PHONE = { width: 390, height: 800 };

/** A page of the app drawn at a fixed width and scaled to fit its box, so it looks like a screen. */
function Scaled({
  src,
  width,
  height,
  title,
  frameKey,
}: {
  src: string;
  width: number;
  /** A fixed height (the phone); without it the frame fills its box. */
  height?: number;
  title: string;
  frameKey: string;
}) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ scale: 1, height: height ?? 720 });
  useEffect(() => {
    const element = box.current;
    if (!element) return;
    const measure = () => {
      const scale = height
        ? Math.min(element.clientWidth / width, element.clientHeight / height)
        : element.clientWidth / width;
      setSize({ scale, height: height ?? element.clientHeight / scale });
    };
    measure();
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    return () => {
      watch.disconnect();
    };
  }, [width, height]);
  return (
    <div className="demo-scaled" ref={box}>
      <iframe
        key={frameKey}
        src={src}
        title={title}
        style={{
          width,
          height: size.height,
          transform: `scale(${String(size.scale)})`,
        }}
      />
    </div>
  );
}

function IntroCard({
  onStart,
  started,
  busy,
}: {
  onStart: () => void;
  started: boolean;
  busy: boolean;
}) {
  return (
    <div className="demo-card">
      <p className="demo-kicker">STAIRS Physiotherapy &amp; Fitness</p>
      <h1>One system for all five branches</h1>
      <p className="demo-lead">
        Clients book on WhatsApp by themselves, any time. The front desk, physios and the owner each
        see exactly what they need, and the owner always knows where money is being lost.
      </p>
      <h2>Five questions for today</h2>
      <ol className="demo-problems">
        {ANSWERS.map((item) => (
          <li key={item.problem}>{item.problem}</li>
        ))}
      </ol>
      <button type="button" className="btn demo-start" disabled={busy} onClick={onStart}>
        <Icon name="check" />
        {started ? 'Start a new story' : 'Start the story'}
      </button>
      <p className="note">
        Sample data. Branches, services and prices are from the STAIRS website.
      </p>
    </div>
  );
}

function MessagesCard() {
  return (
    <div className="demo-card">
      <h1>Every WhatsApp message</h1>
      <table className="demo-table">
        <thead>
          <tr>
            <th>Message</th>
            <th>When it goes</th>
          </tr>
        </thead>
        <tbody>
          {ALL_MESSAGES.map((item) => (
            <tr key={item.what}>
              <td>{item.what}</td>
              <td>{item.when}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function CloseCard() {
  return (
    <div className="demo-card">
      <h1>What changes for STAIRS</h1>
      <table className="demo-table">
        <thead>
          <tr>
            <th>Today</th>
            <th>With this system</th>
          </tr>
        </thead>
        <tbody>
          {ANSWERS.map((item) => (
            <tr key={item.problem}>
              <td>{item.problem}</td>
              <td>
                <strong>{item.answer}</strong>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h2>A simple first step</h2>
      <p className="demo-lead">
        Start with Koramangala for one month on your real WhatsApp number. If it brings more
        bookings and fewer lost fees, roll it out to all five branches.
      </p>
    </div>
  );
}

function Waiting({ scene }: { scene: Scene }) {
  return (
    <div className="demo-card demo-waiting">
      <h2>{scene.waitFor === 'visit' ? 'No visit booked yet' : 'Not a client yet'}</h2>
      <p className="demo-lead">
        Go back to “Books at night” and book a visit on the phone first. This scene then opens on
        that visit.
      </p>
    </div>
  );
}

/**
 * The demo showcase: the scenes in order on the left, the real screen in the middle, the
 * client's WhatsApp on the right. One person goes through the whole story.
 */
export function Showcase({ ctx, index }: { ctx: DemoContext; index: number }) {
  const router = useRouter();
  const scene = SCENES[index] ?? SCENES[0];
  const [notes, setNotes] = useState(true);
  const [busy, startTransition] = useTransition();
  const [phones, setPhones] = useState<{ late?: string; owner?: string }>({});
  const [phoneTurn, setPhoneTurn] = useState(0);

  const go = useCallback(
    (to: number, run = ctx.run, say = ctx.say) => {
      const query = new URLSearchParams({ scene: String(to) });
      if (run) query.set('run', run);
      if (say) query.set('say', say);
      router.push(`/demo?${query.toString()}`);
    },
    [ctx.run, ctx.say, router],
  );

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.target instanceof HTMLInputElement || event.target instanceof HTMLTextAreaElement)
        return;
      if (event.key === 'ArrowRight' && index < SCENES.length - 1) go(index + 1);
      if (event.key === 'ArrowLeft' && index > 0) go(index - 1);
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [go, index]);

  // The late-change client and the owner each have their own test phone, opened when needed.
  useEffect(() => {
    if (scene?.phone === 'late' && !phones.late && ctx.late) {
      const clientId = ctx.late.clientId;
      startTransition(async () => {
        const result = await phoneAsClientAction(clientId);
        if (result.ok && result.data) {
          const as = result.data.as;
          setPhones((was) => ({ ...was, late: as }));
        }
      });
    }
    if (scene?.phone === 'owner' && !phones.owner) {
      startTransition(async () => {
        const result = await phoneAsOwnerAction();
        if (result.ok && result.data) {
          const as = result.data.as;
          setPhones((was) => ({ ...was, owner: as }));
        }
      });
    }
  }, [scene?.phone, phones, ctx.late]);

  const start = () => {
    startTransition(async () => {
      const result = await phoneNewAction('KNEE');
      if (result.ok && result.data) go(1, result.data.as, result.data.say);
    });
  };

  if (!scene) return null;
  const screen = scene.screen ? scene.screen(ctx) : null;
  const waiting = scene.screen && !screen && scene.waitFor;
  const phoneAs =
    scene.phone === 'story'
      ? ctx.run
      : scene.phone === 'late'
        ? phones.late
        : scene.phone === 'owner'
          ? phones.owner
          : null;
  const phoneSrc = phoneAs
    ? `/demo/phone?${new URLSearchParams({
        as: phoneAs,
        ...(scene.phone === 'story' && ctx.say ? { say: ctx.say } : {}),
        ...(scene.sends ? { sends: '1' } : {}),
      }).toString()}`
    : null;

  let main: ReactNode;
  if (scene.card === 'intro')
    main = <IntroCard onStart={start} started={Boolean(ctx.run)} busy={busy} />;
  else if (scene.card === 'messages') main = <MessagesCard />;
  else if (scene.card === 'close') main = <CloseCard />;
  else if (waiting) main = <Waiting scene={scene} />;
  else if (screen)
    main = <Scaled src={screen} width={SCREEN_WIDTH} title={scene.title} frameKey={screen} />;

  return (
    <div className={notes ? 'demo' : 'demo no-notes'}>
      <nav className="demo-rail" aria-label="Scenes">
        <p className="demo-brand">STAIRS demo</p>
        <ol>
          {SCENES.map((item, at) => (
            <li key={item.key}>
              <button
                type="button"
                aria-current={at === index ? 'step' : undefined}
                className={at < index ? 'done' : undefined}
                onClick={() => {
                  go(at);
                }}
              >
                <span className="demo-num">{at < index ? '✓' : String(at)}</span>
                {item.short}
              </button>
            </li>
          ))}
        </ol>
        <label className="demo-toggle">
          <input
            type="checkbox"
            checked={notes}
            onChange={(event) => {
              setNotes(event.target.checked);
            }}
          />
          Presenter notes
        </label>
        <a className="link demo-exit" href="/home">
          Leave the demo
        </a>
      </nav>

      <section className="demo-stage">
        <header className="demo-head">
          <p className="demo-kicker">
            Scene {String(index)} of {String(SCENES.length - 1)}
          </p>
          <h1>{scene.title}</h1>
          <p className="demo-notice">{scene.notice}</p>
        </header>
        <div className="demo-main">{main}</div>
        {notes && (scene.steps.length > 0 || scene.lines.length > 0) ? (
          <aside className="demo-notes" aria-label="Presenter notes">
            <div>
              <h2>Press</h2>
              <ol>
                {scene.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </div>
            <div>
              <h2>Say</h2>
              <ul>
                {scene.lines.map((line) => (
                  <li key={line}>{line}</li>
                ))}
              </ul>
            </div>
          </aside>
        ) : null}
        <footer className="demo-foot">
          <button
            type="button"
            className="btn quiet"
            disabled={index === 0}
            onClick={() => {
              go(index - 1);
            }}
          >
            ← Back
          </button>
          {scene.messages.length > 0 ? (
            <ul className="demo-msgs" aria-label="WhatsApp messages in this scene">
              {scene.messages.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          ) : (
            <span />
          )}
          <button
            type="button"
            className="btn"
            disabled={index === SCENES.length - 1 || (index === 0 && !ctx.run)}
            onClick={() => {
              go(index + 1);
            }}
          >
            Next →
          </button>
        </footer>
      </section>

      <aside className="demo-side" aria-label="The client’s WhatsApp">
        <div className="demo-phone-frame">
          {phoneSrc ? (
            <Scaled
              src={phoneSrc}
              width={PHONE.width}
              height={PHONE.height}
              title="WhatsApp test phone"
              frameKey={`${phoneSrc}#${String(phoneTurn)}`}
            />
          ) : (
            <p className="demo-phone-off">
              {scene.phone === 'late' && !ctx.late
                ? 'No client has a visit inside the notice period right now.'
                : 'The client’s WhatsApp appears here.'}
            </p>
          )}
        </div>
        {phoneSrc ? (
          <button
            type="button"
            className="btn quiet demo-back-chat"
            onClick={() => {
              setPhoneTurn((turn) => turn + 1);
            }}
          >
            Back to the chat
          </button>
        ) : null}
      </aside>
    </div>
  );
}
