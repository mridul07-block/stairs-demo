import { describe, expect, it } from 'vitest';
import { redact } from './redact';
import { isKnownWord } from './vocabulary';

describe('redact', () => {
  it('removes phone numbers, however they are written', () => {
    expect(redact('call me on 98450 12345 please')).toBe('call me on [hidden] please');
    expect(redact('my number +91-98450-12345')).toBe('my number [hidden]');
    expect(redact('(080) 4123 4567')).toBe('[hidden]');
  });

  it('keeps short numbers that are part of the question', () => {
    expect(redact('do you have a slot at 6 pm on the 24th?')).toBe(
      'do you have a slot at 6 pm on the 24th?',
    );
    expect(redact('how much for 10 sessions')).toBe('how much for 10 sessions');
  });

  it('removes email and web addresses', () => {
    expect(redact('write to rohan.k@example.com or see https://example.com/me')).toBe(
      'write to [hidden] or see [hidden]',
    );
  });

  it('removes a name the person gives', () => {
    expect(redact('Hi, my name is Rohan Kapoor and my knee hurts')).toBe(
      'Hi, my name is [hidden] and my knee hurts',
    );
    expect(redact("I'm Meera, do you do sports massage?")).toBe(
      "I'm [hidden], do you do sports massage?",
    );
    expect(redact('This is Farhan from Indiranagar')).toBe('This is [hidden] from Indiranagar');
  });

  it('does not treat an ordinary sentence as a name', () => {
    expect(redact('i am looking for physiotherapy')).toBe('i am looking for physiotherapy');
  });

  it('removes every word of the name WhatsApp shows', () => {
    expect(redact('Thanks, Tanvi here. Is Sunday open?', 'Tanvi Rao')).toBe(
      'Thanks, [hidden] here. Is Sunday open?',
    );
    expect(redact('rao family booking', 'Tanvi Rao')).toBe('[hidden] family booking');
    expect(redact('a strong problem', 'Tanvi Pro')).toBe('a strong problem');
  });

  it('removes a name with no capital letter, wherever it stands', () => {
    expect(redact('hi i am rahul sharma, my mother sunita needs physio for her knee')).toBe(
      'hi i am [hidden], my mother [hidden] needs physio for her knee',
    );
    expect(redact('mera naam priya hai, kal appointment chahiye')).toBe(
      'mera naam [hidden] hai, kal appointment chahiye',
    );
    expect(redact('booking for venkatesh iyer tomorrow at 6 pm')).toBe(
      'booking for [hidden] tomorrow at 6 pm',
    );
  });

  it('hides a capitalised word after an introduction even when it is an everyday word', () => {
    expect(redact('Hello, I am Will and I want to book')).toBe(
      'Hello, I am [hidden] and I want to book',
    );
  });

  it('keeps everyday words in their plain forms', () => {
    const message = "I'm moving my sessions, the injuries are healing and it's booked already";
    expect(redact(message)).toBe(message);
    expect(redact('pain/stiffness in my lower back')).toBe('pain stiffness in my lower back');
  });

  it('hides anything it does not know, and says so with one mark', () => {
    expect(redact('zxqv plorb snarf what does it cost')).toBe('[hidden] what does it cost');
  });

  it('has no given names on its list of everyday words', () => {
    const names = 'rahul priya sunita amit meera rohan kavya arjun farhan lena rose mark raj dev';
    for (const name of `${names} june april grace joy sunny happy baby lucky`.split(' ')) {
      expect(isKnownWord(name), name).toBe(false);
    }
  });

  it('keeps the message short', () => {
    expect(redact('x '.repeat(900)).length).toBeLessThanOrEqual(400);
  });
});
