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

describe('days in India', () => {
  it('turns a day and a clock time into the right instant, and back', async () => {
    const { atIst, istDay, istMinutes } = await import('./ist');
    const at = atIst('2026-12-18', 9 * 60 + 30);
    expect(at.toISOString()).toBe('2026-12-18T04:00:00.000Z');
    expect(istDay(at)).toBe('2026-12-18');
    expect(istMinutes(at)).toBe(570);
    expect(istDay(atIst('2026-12-18', 0))).toBe('2026-12-18');
    expect(atIst('2026-12-18').toISOString()).toBe('2026-12-17T18:30:00.000Z');
  });

  it('counts and moves across months and years', async () => {
    const { addDays, daysBetween, mondayOf, monthStart, weekdayOf } = await import('./ist');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(daysBetween('2026-12-18', '2027-01-01')).toBe(14);
    expect(weekdayOf('2026-12-18')).toBe(5);
    expect(mondayOf('2026-12-18')).toBe('2026-12-14');
    expect(mondayOf('2026-12-20')).toBe('2026-12-14');
    expect(monthStart('2026-12-18')).toBe('2026-12-01');
  });

  it('writes times and days the way people say them', async () => {
    const { clockOf, dateLabel, isDay, longDay, relativeDay, shortDay } = await import('./ist');
    expect(clockOf(0)).toBe('12:00 am');
    expect(clockOf(630)).toBe('10:30 am');
    expect(clockOf(12 * 60)).toBe('12:00 pm');
    expect(clockOf(17 * 60 + 5)).toBe('5:05 pm');
    expect(longDay('2026-12-18')).toBe('Friday 18 December');
    expect(shortDay('2026-12-18')).toBe('Fri 18 Dec');
    expect(dateLabel('2027-01-24', '2026-12-18')).toBe('24 Jan 2027');
    expect(relativeDay('2026-12-19', '2026-12-18')).toBe('Tomorrow');
    expect(isDay('2026-02-30')).toBe(true);
    expect(isDay('18-12-2026')).toBe(false);
  });
});
