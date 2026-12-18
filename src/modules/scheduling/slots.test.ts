import { describe, expect, it } from 'vitest';
import { freeStarts, insideWindows, spacedStarts } from './slots';

const morning = { startMin: 8 * 60, endMin: 14 * 60 };
const at = (hour: number, minute = 0) => hour * 60 + minute;

describe('free times', () => {
  it('offers every grid step where an hour fits in the working hours', () => {
    const starts = freeStarts({ windows: [morning], busy: [], durationMin: 60, gridMin: 30 });
    expect(starts[0]).toBe(at(8));
    expect(starts.at(-1)).toBe(at(13));
    expect(starts).toHaveLength(11);
  });

  it('leaves out anything that touches a visit', () => {
    const starts = freeStarts({
      windows: [morning],
      busy: [{ startMin: at(10), endMin: at(11) }],
      durationMin: 60,
      gridMin: 30,
    });
    expect(starts).not.toContain(at(9, 30));
    expect(starts).not.toContain(at(10));
    expect(starts).not.toContain(at(10, 30));
    expect(starts).toContain(at(9));
    expect(starts).toContain(at(11));
  });

  it('offers nothing earlier than now, rounded up to the grid', () => {
    const starts = freeStarts({
      windows: [morning],
      busy: [],
      durationMin: 60,
      gridMin: 30,
      notBeforeMin: at(10, 20),
    });
    expect(starts[0]).toBe(at(10, 30));
  });

  it('never runs past the end of the working hours', () => {
    const starts = freeStarts({ windows: [morning], busy: [], durationMin: 90, gridMin: 60 });
    expect(starts.at(-1)).toBe(at(12));
  });

  it('handles a split day and a person who is off', () => {
    const split = [
      { startMin: at(8), endMin: at(10) },
      { startMin: at(16), endMin: at(18) },
    ];
    expect(freeStarts({ windows: split, busy: [], durationMin: 60, gridMin: 60 })).toEqual([
      at(8),
      at(9),
      at(16),
      at(17),
    ]);
    expect(freeStarts({ windows: [], busy: [], durationMin: 60, gridMin: 30 })).toEqual([]);
  });

  it('knows when a visit sits inside working hours', () => {
    expect(insideWindows([morning], { startMin: at(13), endMin: at(14) })).toBe(true);
    expect(insideWindows([morning], { startMin: at(13, 30), endMin: at(14, 30) })).toBe(false);
  });

  it('shows one free time per stretch on the calendar', () => {
    expect(spacedStarts([at(8), at(8, 30), at(9), at(9, 30), at(11)], 60)).toEqual([
      at(8),
      at(9),
      at(11),
    ]);
  });
});
