import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/modules/scheduling', () => ({
  BookingError: class extends Error {},
  stepVisit: vi.fn(),
}));
vi.mock('@/modules/access', () => ({ SYSTEM: { kind: 'system' } }));

const { stepFor } = await import('./play-day');

const at = (clock: string) => new Date(`2026-12-18T${clock}:00+05:30`);
const visit = (status: string, id = '00000000-0000-4000-8000-000000000001') => ({
  id,
  status,
  startsAt: at('11:00'),
  endsAt: at('12:00'),
});
/** Ends in 0000: the one visit in 25 that does not come, and an even number. */
const UNLUCKY = '00000000-0000-4000-8000-000000000000';
/** Ends in an even number that is not a multiple of 25. */
const EARLY = '00000000-0000-4000-8000-000000000002';

describe('playing the demo day', () => {
  it('leaves a visit alone until shortly before its time', () => {
    expect(stepFor(visit('booked', EARLY), at('10:40'))).toBeNull();
  });

  it('checks in half the clients a little early, and not the other half', () => {
    expect(stepFor(visit('booked', EARLY), at('10:52'))).toBe('arrive');
    expect(stepFor(visit('booked'), at('10:52'))).toBeNull();
    expect(stepFor(visit('arrived', EARLY), at('10:55'))).toBeNull();
  });

  it('lets a visit show as late for a few minutes, then starts it', () => {
    expect(stepFor(visit('booked'), at('11:03'))).toBeNull();
    expect(stepFor(visit('booked'), at('11:05'))).toBe('start');
    expect(stepFor(visit('arrived'), at('11:20'))).toBe('start');
    expect(stepFor(visit('in_session'), at('11:20'))).toBeNull();
  });

  it('finishes a visit once its time is over, wherever it had got to', () => {
    expect(stepFor(visit('booked'), at('12:00'))).toBe('finish');
    expect(stepFor(visit('arrived'), at('12:30'))).toBe('finish');
    expect(stepFor(visit('in_session'), at('15:00'))).toBe('finish');
  });

  it('marks about one in 25 as not having come, and only if nobody checked them in', () => {
    expect(stepFor(visit('booked', UNLUCKY), at('12:10'))).toBe('no_show');
    expect(stepFor(visit('arrived', UNLUCKY), at('12:10'))).toBe('finish');
  });

  it('gives the same visit the same answer every time', () => {
    const first = stepFor(visit('booked', UNLUCKY), at('12:10'));
    expect(stepFor(visit('booked', UNLUCKY), at('12:40'))).toBe(first);
  });
});
