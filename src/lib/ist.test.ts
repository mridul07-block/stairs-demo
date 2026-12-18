import { describe, expect, it } from 'vitest';
import { greeting, istHour, istLongDate } from './ist';

describe('India time', () => {
  it('reads the hour in India, not in UTC', () => {
    expect(istHour(new Date('2026-12-18T04:00:00Z'))).toBe(9);
    expect(istHour(new Date('2026-12-18T18:30:00Z'))).toBe(0);
  });

  it('moves to the next day at midnight in India', () => {
    expect(istLongDate(new Date('2026-12-18T18:29:00Z'))).toBe('Friday 18 December');
    expect(istLongDate(new Date('2026-12-18T18:30:00Z'))).toBe('Saturday 19 December');
  });

  it('greets by the time of day in India', () => {
    expect(greeting(new Date('2026-12-18T03:00:00Z'))).toBe('Good morning');
    expect(greeting(new Date('2026-12-18T08:00:00Z'))).toBe('Good afternoon');
    expect(greeting(new Date('2026-12-18T13:00:00Z'))).toBe('Good evening');
  });
});
