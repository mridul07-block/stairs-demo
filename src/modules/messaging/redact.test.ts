import { describe, expect, it } from 'vitest';
import { redact } from './redact';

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
    expect(redact('a strong grao', 'Tanvi Rao')).toBe('a strong grao');
  });

  it('keeps the message short', () => {
    expect(redact('x '.repeat(900)).length).toBeLessThanOrEqual(400);
  });
});
