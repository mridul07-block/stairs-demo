import { describe, expect, it } from 'vitest';
import {
  hourWords,
  rangeWords,
  settingShape,
  typedToValue,
  valueToTyped,
  valueWords,
} from './describe';
import { SETTING_KEYS, SETTINGS } from './registry';

describe('how a rule is shown and typed', () => {
  it('knows what kind of thing every rule is', () => {
    expect(settingShape('cancel.notice_hours')).toEqual({ kind: 'number', min: 0, max: 168 });
    expect(settingShape('cancel.late_releases_credit')).toEqual({ kind: 'yesno' });
    expect(settingShape('fee.late_cancel_paise')).toEqual({
      kind: 'money',
      min: 0,
      max: 10_000_000,
    });
    expect(settingShape('booking.grid_minutes')).toEqual({ kind: 'choice', options: [15, 30, 60] });
    expect(settingShape('messages.until_hour')).toEqual({ kind: 'hour', min: 1, max: 24 });
    expect(settingShape('bot.handoff_line')).toEqual({ kind: 'text', maxLength: 600 });
  });

  it('writes hours of the day the way people say them', () => {
    expect(hourWords(8)).toBe('8 am');
    expect(hourWords(20)).toBe('8 pm');
    expect(hourWords(12)).toBe('12 noon');
    expect(hourWords(0)).toBe('12 midnight');
    expect(hourWords(23)).toBe('11 pm');
    expect(hourWords(24)).toBe('12 midnight, the end of the day');
  });

  it('writes a value with its unit in plain words', () => {
    expect(valueWords('cancel.notice_hours', 24)).toBe('24 hours');
    expect(valueWords('cancel.notice_hours', 1)).toBe('1 hour');
    expect(valueWords('capacity.target_fullness_pct', 80)).toBe('80 percent');
    expect(valueWords('messages.low_sessions', 1)).toBe('1 session');
    expect(valueWords('fee.late_cancel_paise', 60_000)).toBe('₹600');
    expect(valueWords('fee.late_cancel_senior_paise', 120_050)).toBe('₹1,200.50');
    expect(valueWords('no_show.uses_credit', true)).toBe('Yes');
    expect(valueWords('no_show.uses_credit', false)).toBe('No');
    expect(valueWords('messages.from_hour', 8)).toBe('8 am');
    expect(valueWords('bot.handoff_line', 'Someone will reply.')).toBe('Someone will reply.');
  });

  it('says what may be typed, in plain words', () => {
    expect(rangeWords('cancel.notice_hours')).toBe('A whole number from 0 to 168 hours.');
    expect(rangeWords('booking.grid_minutes')).toBe('15, 30 or 60 minutes.');
    expect(rangeWords('fee.no_show_paise')).toBe(
      'Whole rupees or rupees and paise, from ₹0 to ₹1,00,000.',
    );
    expect(rangeWords('messages.from_hour')).toBe('From 12 midnight to 11 pm.');
    expect(rangeWords('no_show.uses_credit')).toBe('Yes or no.');
    expect(rangeWords('bot.answer_hours')).toBe('Up to 600 letters. It cannot be left empty.');
  });

  it('reads what was typed: rupees become paise, numbers stay whole', () => {
    expect(typedToValue('fee.late_cancel_paise', '750')).toBe(75_000);
    expect(typedToValue('fee.late_cancel_paise', '₹1,200.50')).toBe(120_050);
    expect(typedToValue('cancel.notice_hours', ' 12 ')).toBe(12);
    expect(typedToValue('no_show.uses_credit', false)).toBe(false);
    expect(typedToValue('bot.handoff_line', ' Hello ')).toBe(' Hello ');
  });

  it('what cannot be read is refused by the rule itself', () => {
    const refused = (key: (typeof SETTING_KEYS)[number], typed: unknown) =>
      !SETTINGS[key].schema.safeParse(typedToValue(key, typed)).success;
    expect(refused('fee.late_cancel_paise', 'a lot')).toBe(true);
    expect(refused('fee.late_cancel_paise', '-5')).toBe(true);
    expect(refused('fee.late_cancel_paise', '100001')).toBe(true);
    expect(refused('cancel.notice_hours', '2.5')).toBe(true);
    expect(refused('cancel.notice_hours', '169')).toBe(true);
    expect(refused('cancel.notice_hours', '')).toBe(true);
    expect(refused('booking.grid_minutes', '20')).toBe(true);
    expect(refused('no_show.uses_credit', 'yes')).toBe(true);
    expect(refused('bot.handoff_line', '   ')).toBe(true);
    expect(refused('bot.handoff_line', 'x'.repeat(601))).toBe(true);
    expect(refused('booking.grid_minutes', '15')).toBe(false);
    expect(refused('fee.late_cancel_paise', '100000')).toBe(false);
  });

  it('every starting value goes into its form and comes back the same', () => {
    for (const key of SETTING_KEYS) {
      const start: unknown = SETTINGS[key].default;
      const back = SETTINGS[key].schema.parse(typedToValue(key, valueToTyped(key, start)));
      expect(back, key).toBe(start);
      expect(valueWords(key, start), key).not.toBe('');
      expect(rangeWords(key), key).toMatch(/\.$/);
    }
  });
});
