import { describe, expect, it } from 'vitest';
import { atIst } from '@/lib/ist';
import {
  hoursProblem,
  inTheWayWords,
  leaveSpan,
  leaveWords,
  minToTime,
  strandedVisits,
  timeToMin,
  weekLines,
  type Stretch,
} from './rules';

const HERE = 'here';
const THERE = 'there';
const stretch = (weekday: number, startMin: number, endMin: number, branchId = HERE): Stretch => ({
  branchId,
  weekday,
  startMin,
  endMin,
});
/** Monday 21 December 2026 in India. */
const MONDAY = '2026-12-21';
const visit = (day: string, startMin: number, minutes = 60, branchId = HERE) => ({
  branchId,
  startsAt: atIst(day, startMin),
  endsAt: atIst(day, startMin + minutes),
});

describe('clock times in a time box', () => {
  it('goes from minutes to a time and back', () => {
    expect(minToTime(570)).toBe('09:30');
    expect(minToTime(0)).toBe('00:00');
    expect(timeToMin('09:30')).toBe(570);
    expect(timeToMin('9:05')).toBe(545);
    expect(timeToMin('24:00')).toBe(1440);
  });

  it('refuses what is not a time', () => {
    expect(timeToMin('')).toBeNull();
    expect(timeToMin('9')).toBeNull();
    expect(timeToMin('09:60')).toBeNull();
    expect(timeToMin('24:30')).toBeNull();
    expect(timeToMin('half past nine')).toBeNull();
  });
});

describe('a week of hours', () => {
  it('accepts ordinary hours, split days and an empty week', () => {
    expect(hoursProblem([])).toBeNull();
    expect(hoursProblem([stretch(1, 480, 840), stretch(2, 480, 840)])).toBeNull();
    expect(hoursProblem([stretch(1, 480, 720), stretch(1, 780, 1140, THERE)])).toBeNull();
    // One stretch may start the minute another ends.
    expect(hoursProblem([stretch(1, 480, 720), stretch(1, 720, 900)])).toBeNull();
  });

  it('says what is wrong, naming the day', () => {
    expect(hoursProblem([stretch(1, 840, 480)])).toBe(
      'Monday: the finish must be later than the start.',
    );
    expect(hoursProblem([stretch(3, 600, 600)])).toBe(
      'Wednesday: the finish must be later than the start.',
    );
    expect(hoursProblem([stretch(2, 600, 610)])).toBe(
      'Tuesday: a stretch of work must be at least 15 minutes.',
    );
    expect(hoursProblem([stretch(5, Number.NaN, 600)])).toBe(
      'Friday: fill in both the start and the finish.',
    );
    expect(hoursProblem([stretch(7, 480, 840)])).toBe('One of the days is not a day of the week.');
  });

  it('refuses two stretches that overlap on one day, even at different branches', () => {
    expect(hoursProblem([stretch(6, 480, 840), stretch(6, 780, 1140, THERE)])).toBe(
      'Saturday: two stretches of work overlap. A person can be in one place at a time.',
    );
    expect(hoursProblem([stretch(6, 480, 840), stretch(0, 780, 1140)])).toBeNull();
  });

  it('writes the week in as few lines as it takes', () => {
    const sixDays = [1, 2, 3, 4, 5, 6].map((weekday) => stretch(weekday, 480, 840));
    expect(weekLines(sixDays)).toEqual([{ days: 'Mon to Sat', hours: '8:00 am to 2:00 pm' }]);
    expect(weekLines([stretch(1, 540, 900), stretch(3, 540, 900), stretch(5, 780, 1140)])).toEqual([
      { days: 'Mon, Wed', hours: '9:00 am to 3:00 pm' },
      { days: 'Fri', hours: '1:00 pm to 7:00 pm' },
    ]);
    // Sunday comes last, and a split day is written in order.
    expect(weekLines([stretch(0, 600, 720), stretch(1, 780, 1140), stretch(1, 480, 720)])).toEqual([
      { days: 'Mon', hours: '8:00 am to 12:00 pm, and 1:00 pm to 7:00 pm' },
      { days: 'Sun', hours: '10:00 am to 12:00 pm' },
    ]);
    expect(weekLines([])).toEqual([]);
  });

  it('names the branch when asked to', () => {
    const name = (id: string) => (id === HERE ? 'Whitefield' : 'Ulsoor');
    expect(weekLines([stretch(1, 480, 840), stretch(2, 480, 840, THERE)], name)).toEqual([
      { days: 'Mon', hours: '8:00 am to 2:00 pm at Whitefield' },
      { days: 'Tue', hours: '8:00 am to 2:00 pm at Ulsoor' },
    ]);
  });
});

describe('booked visits and a change of hours', () => {
  const before = [stretch(1, 480, 840), stretch(2, 480, 840)];

  it('finds the visits the new hours would leave outside', () => {
    const early = visit(MONDAY, 480);
    const late = visit(MONDAY, 780);
    const after = [stretch(1, 600, 840), stretch(2, 480, 840)];
    expect(strandedVisits(before, after, [early, late])).toEqual([early]);
  });

  it('a visit must fit whole: one that runs past the new finish is in the way', () => {
    const last = visit(MONDAY, 780);
    expect(strandedVisits(before, [stretch(1, 480, 810)], [last])).toEqual([last]);
    expect(strandedVisits(before, [stretch(1, 480, 840)], [last])).toEqual([]);
  });

  it('removing a day, or moving it to another branch, strands that day', () => {
    const monday = visit(MONDAY, 600);
    const tuesday = visit('2026-12-22', 600);
    expect(strandedVisits(before, [stretch(2, 480, 840)], [monday, tuesday])).toEqual([monday]);
    expect(strandedVisits(before, [stretch(1, 480, 840, THERE)], [monday])).toEqual([monday]);
  });

  it('longer hours strand nothing, and a visit already outside is not counted', () => {
    const inside = visit(MONDAY, 600);
    const alreadyOutside = visit(MONDAY, 1000);
    expect(strandedVisits(before, [stretch(1, 420, 900)], [inside, alreadyOutside])).toEqual([]);
    expect(strandedVisits(before, [], [alreadyOutside])).toEqual([]);
  });

  it('says how many are in the way, when, and what to do', () => {
    expect(inTheWayWords([atIst(MONDAY, 600)])).toBe(
      '1 booked visit is in the way: Mon 21 Dec at 10:00 am. Move or cancel it in the Calendar first. Nothing has been changed.',
    );
    const five = [900, 600, 660, 720, 780].map((minute) => atIst(MONDAY, minute));
    expect(inTheWayWords(five)).toBe(
      '5 booked visits are in the way: Mon 21 Dec at 10:00 am, Mon 21 Dec at 11:00 am, Mon 21 Dec at 12:00 pm and 2 more. Move or cancel them in the Calendar first. Nothing has been changed.',
    );
  });
});

describe('time off', () => {
  it('whole days run from the start of the first to the end of the last, in India', () => {
    const span = leaveSpan({ firstDay: MONDAY, lastDay: '2026-12-23' });
    expect(span.startsAt.toISOString()).toBe('2026-12-20T18:30:00.000Z');
    expect(span.endsAt.toISOString()).toBe('2026-12-23T18:30:00.000Z');
    expect(leaveWords(span.startsAt, span.endsAt)).toBe('Mon 21 Dec to Wed 23 Dec');
  });

  it('one whole day reads as that day', () => {
    const span = leaveSpan({ firstDay: MONDAY, lastDay: MONDAY });
    expect(leaveWords(span.startsAt, span.endsAt)).toBe('Mon 21 Dec');
  });

  it('part of a day keeps its times', () => {
    const span = leaveSpan({ firstDay: MONDAY, lastDay: MONDAY, fromMin: 840, toMin: 1020 });
    expect(span.startsAt).toEqual(atIst(MONDAY, 840));
    expect(span.endsAt).toEqual(atIst(MONDAY, 1020));
    expect(leaveWords(span.startsAt, span.endsAt)).toBe('Mon 21 Dec, 2:00 pm to 5:00 pm');
    const two = leaveSpan({ firstDay: MONDAY, lastDay: '2026-12-22', fromMin: 840, toMin: 600 });
    expect(leaveWords(two.startsAt, two.endsAt)).toBe(
      'Mon 21 Dec, 2:00 pm to Tue 22 Dec, 10:00 am',
    );
  });
});
