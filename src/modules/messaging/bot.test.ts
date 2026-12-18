import { describe, expect, it } from 'vitest';
import { SETTINGS } from '@/modules/settings';
import { decide, type BotContext, type Decision } from './bot';
import type { InboundContent } from './inbound';
import { shownText } from './outgoing';

const base: BotContext = {
  today: '2026-12-18',
  displayName: 'Meera Nair',
  client: null,
  adName: null,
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
      'Hi Arjun 👋 📦 You have *4 physiotherapy sessions* left, valid until 14 Mar 2027.',
    );
    expect(said(decision)).toContain('Your next visit: *tomorrow, Sat 19 Dec at 10:00 am*');
    const [menu] = decision.say;
    expect(menu?.kind === 'buttons' && menu.buttons.map((button) => button.title)).toEqual([
      'Book a visit',
      'Change or cancel',
      'Talk to our team',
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
    expect(said(none)).toContain('no upcoming visits');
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
    expect(prices).toContain('Physiotherapy: *₹1,500*');
    expect(prices).not.toContain('Nutrition');
  });
});

describe('urgent words', () => {
  it('come before anything else, alert the team and stop the assistant', () => {
    for (const context of [client, base]) {
      const decision = decide(context, text('I have chest pain and want to book'));
      expect(decision.urgent).toBe(true);
      expect(decision.handOff).toBe(true);
      expect(said(decision)).toContain('call *112*');
      expect(kinds(decision)).toEqual(['text']);
    }
  });
});

describe('the assistant with someone new', () => {
  const formOf = (decision: Decision) => decision.say.find((message) => message.kind === 'form');

  it('welcomes them by name and offers the booking form, asking nothing', () => {
    const decision = decide(base, text('Hello'));
    expect(kinds(decision)).toEqual(['text', 'form']);
    const form = formOf(decision);
    expect(form?.kind === 'form' && form.form).toBe('booking');
    expect(said(decision)).toContain('Hi Meera 👋 Welcome to *STAIRS Physiotherapy & Fitness*.');
    expect(decision.step).toEqual({ greeted: true });
  });

  it('names the ad they came from', () => {
    const decision = decide({ ...base, adName: 'Knee pain when you run?' }, text('Hi'));
    expect(said(decision)).toContain('Thank you for your interest in “Knee pain when you run?”.');
    expect(kinds(decision)).toEqual(['text', 'form']);
  });

  it('answers a question in the first message, then offers the form', () => {
    const decision = decide(base, text('Where are you located?'));
    expect(said(decision)).toContain('*Koramangala*\n1 Sample Road');
    expect(kinds(decision)).toEqual(['text', 'text', 'form']);
    expect(decision.step).toEqual({ greeted: true });
  });

  it('does not welcome twice', () => {
    const greeted = { ...base, step: { greeted: true } };
    expect(said(decide(greeted, text('what do you charge')))).not.toContain('Welcome');
    const unknown = decide(greeted, text('blue elephants'));
    const [menu] = unknown.say;
    expect(menu?.kind === 'buttons' && menu.buttons.map((button) => button.title)).toEqual([
      'Book a visit',
      'Prices',
      'Talk to our team',
    ]);
  });

  it('opens the form at once for anyone who asks to book, and hands over when asked', () => {
    expect(
      kinds(decide({ ...base, step: { greeted: true } }, text('I want to book a slot'))),
    ).toEqual(['form']);
    expect(kinds(decide(base, press('menu.book')))).toEqual(['form']);
    expect(decide(base, press('menu.talk')).handOff).toBe(true);
    expect(said(decide({ ...base, step: { greeted: true } }, press('menu.prices')))).toContain(
      'Price per session',
    );
  });

  it('asks nothing about health', () => {
    const all = [
      decide(base, text('Hello')),
      decide({ ...base, step: { greeted: true } }, text('ok')),
      decide({ ...base, step: { greeted: true } }, text('what services do you have')),
    ]
      .map(said)
      .join('\n')
      .toLowerCase();
    for (const word of ['pain', 'hurt', 'injur', 'symptom', 'diagnos', 'medical', 'surgery']) {
      expect(all).not.toContain(word);
    }
  });
});
