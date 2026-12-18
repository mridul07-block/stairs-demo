import { describe, expect, it } from 'vitest';
import { resolveSettings, SETTING_KEYS, SETTINGS } from './registry';

describe('settings', () => {
  it('gives every setting a default that passes its own check', () => {
    for (const key of SETTING_KEYS) {
      expect(SETTINGS[key].schema.safeParse(SETTINGS[key].default).success, key).toBe(true);
    }
  });

  it('uses the defaults when nothing is stored', () => {
    const settings = resolveSettings({});
    expect(settings['cancel.notice_hours']).toBe(24);
    expect(settings['fee.late_cancel_paise']).toBe(60_000);
    expect(settings['fee.late_cancel_senior_paise']).toBe(120_000);
  });

  it('uses a stored value, and ignores one that is not valid', () => {
    const settings = resolveSettings({
      'cancel.notice_hours': 12,
      'fee.late_cancel_paise': 'a lot',
      'booking.grid_minutes': 20,
      'not.a.setting': 1,
    });
    expect(settings['cancel.notice_hours']).toBe(12);
    expect(settings['fee.late_cancel_paise']).toBe(60_000);
    expect(settings['booking.grid_minutes']).toBe(30);
  });
});
