import { describe, expect, it } from 'vitest';
import { SETTINGS } from '@/modules/settings';
import { decide, type BotContext, type Decision } from './bot';
import type { InboundContent } from './inbound';
import { shownText } from './outgoing';

const base: BotContext = {
  today: '2026-12-18',
  displayName: 'Meera Nair',
  client: null,
  lead: { wants: null, branchId: null, howSoon: null, beenBefore: null },
  step: null,
  branches: [
    { id: 'b1', slug: 'koramangala', name: 'Koramangala', address: '1 Sample Road' },
    { id: 'b2', slug: 'whitefield', name: 'Whitefield', address: null },
  ],
  services: [
    { key: 'physio', name: 'Physiotherapy', pricePaise: 150_000, bookable: true },
    { key: 'nutrition', name: 'Nutrition plan', pricePaise: 600_000, bookable: false },
  ],
  settings: {
    'bot.answer_hours': SETTINGS['bot.answer_hours'].default,
    'bot.handoff_line': SETTINGS['bot.handoff_line'].default,
    'bot.emergency_words': SETTINGS['bot.emergency_words'].default,
  },
};

const client: BotContext = {
  ...base,
  lead: null,
  client: {
    firstName: 'Arjun',
    wallet: { sessions: [{ name: 'Physiotherapy', left: 4 }], expiresOn: '2027-03-14' },
    next: { day: '2026-12-19', startMin: 600, serviceName: 'Physiotherapy', staffName: 'Asha Rao' },
    upcoming: 1,
  },
};

const text = (value: string): InboundContent => ({ type: 'text', text: value });
const press = (id: string): InboundContent => ({ type: 'button', id, title: id });
const said = (decision: Decision) => decision.say.map(shownText).join('\n');
const kinds = (decision: Decision) => decision.say.map((message) => message.kind);

describe('the assistant with a client', () => {
  it('greets by first name with the balance, the next visit and three choices', () => {
    const decision = decide(client, text('Hi'));
    expect(said(decision)).toContain(
      'Hi Arjun. You have 4 physiotherapy sessions left, valid until 14 Mar 2027.',
    );
    expect(said(decision)).toContain('Your next visit is tomorrow, Sat 19 Dec at 10:00 am');
    const [menu] = decision.say;
    expect(menu?.kind === 'buttons' && menu.buttons.map((button) => button.title)).toEqual([
      'Book a visit',
      'Change or cancel',
      'Talk to us',
    ]);
  });

  it('opens the booking form from the button or from words', () => {
    for (const content of [press('menu.book'), text('can I book for Saturday')]) {
      const [form] = decide(client, content).say;
      expect(form?.kind === 'form' && form.form).toBe('booking');
    }
  });

  it('opens the change form only when something is booked', () => {
    const [form] = decide(client, text('I need to reschedule')).say;
    expect(form?.kind === 'form' && form.form).toBe('change');
    const none = decide(
      { ...client, client: client.client && { ...client.client, upcoming: 0, next: null } },
      press('menu.change'),
    );
    expect(said(none)).toContain('no visits booked');
  });

  it('hands over to a person and goes quiet', () => {
    const decision = decide(client, press('menu.talk'));
    expect(decision.handOff).toBe(true);
    expect(said(decision)).toBe(SETTINGS['bot.handoff_line'].default);
  });

  it('answers facts from settings and the price list, never from itself', () => {
    expect(said(decide(client, text('are you open on sunday')))).toBe(
      SETTINGS['bot.answer_hours'].default,
    );
    const prices = said(decide(client, text('how much is one session')));
    expect(prices).toContain('Physiotherapy: ₹1,500');
    expect(prices).not.toContain('Nutrition');
  });
});

describe('urgent words', () => {
  it('come before anything else, alert the team and stop the assistant', () => {
    for (const context of [client, base]) {
      const decision = decide(context, text('I have chest pain and want to book'));
      expect(decision.urgent).toBe(true);
      expect(decision.handOff).toBe(true);
      expect(said(decision)).toContain('call 112');
      expect(kinds(decision)).toEqual(['text']);
    }
  });
});

describe('the assistant with someone new', () => {
  it('welcomes them and asks the first of four short questions', () => {
    const decision = decide(base, text('Hello'));
    expect(said(decision)).toContain('Hi Meera.');
    expect(decision.step).toEqual({ ask: 'wants' });
    expect(decision.say.at(-1)?.kind).toBe('list');
  });

  it('answers a question first, then carries on asking', () => {
    const decision = decide(base, text('Where are you located?'));
    expect(said(decision)).toContain('Koramangala: 1 Sample Road');
    expect(decision.step).toEqual({ ask: 'wants' });
  });

  it('walks through the four questions and saves each answer', () => {
    let context = { ...base };
    const answers = {};
    const steps: [InboundContent, object][] = [
      [{ type: 'list', id: 'q.wants.physio', title: 'Physiotherapy' }, { wants: 'Physiotherapy' }],
      [{ type: 'list', id: 'q.branch.whitefield', title: 'Whitefield' }, { branchId: 'b2' }],
      [press('q.soon.this_week'), { howSoon: 'This week' }],
      [press('q.before.no'), { beenBefore: false }],
    ];
    let last: Decision = { say: [] };
    for (const [content, expected] of steps) {
      last = decide(context, content);
      expect(last.lead).toEqual(expected);
      Object.assign(answers, last.lead);
      context = {
        ...context,
        lead: { ...(context.lead ?? base.lead), ...last.lead } as BotContext['lead'],
        step: last.step ?? null,
      };
    }
    expect(last.qualified).toBe(true);
    expect(last.step).toBeNull();
    expect(last.say.at(-1)?.kind).toBe('form');
    expect(answers).toEqual({
      wants: 'Physiotherapy',
      branchId: 'b2',
      howSoon: 'This week',
      beenBefore: false,
    });
  });

  it('takes typed answers to an open question', () => {
    const decision = decide({ ...base, step: { ask: 'wants' } }, text('physio for my knee'));
    expect(decision.lead).toEqual({ wants: 'Physiotherapy' });
    expect(decision.step).toEqual({ ask: 'branch' });
    const before = decide(
      {
        ...base,
        lead: { wants: 'Running', branchId: 'b1', howSoon: 'This week', beenBefore: null },
        step: { ask: 'before' },
      },
      text('no, first time'),
    );
    expect(before.lead).toEqual({ beenBefore: false });
    expect(before.qualified).toBe(true);
  });

  it('never makes someone who wants to book answer questions first', () => {
    const decision = decide({ ...base, step: { ask: 'branch' } }, text('I want to book a slot'));
    expect(kinds(decision)).toEqual(['form']);
  });

  it('asks nothing about health', () => {
    const all = [
      decide(base, text('Hello')),
      decide({ ...base, step: { ask: 'wants' } }, text('physio')),
      decide(
        { ...base, lead: { ...base.lead, wants: 'x', branchId: 'b1' } as BotContext['lead'] },
        text('ok'),
      ),
    ]
      .map(said)
      .join('\n')
      .toLowerCase();
    for (const word of ['pain', 'hurt', 'injur', 'symptom', 'diagnos', 'medical', 'surgery']) {
      expect(all).not.toContain(word);
    }
  });
});
