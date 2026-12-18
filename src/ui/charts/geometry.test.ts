import { describe, expect, it } from 'vitest';
import {
  arcPath,
  clamp,
  columnsTop,
  dayPosition,
  funnelPaths,
  heatStep,
  linePath,
  niceTicks,
  percent,
  placeTip,
  ringPoint,
  scaleX,
  scaleY,
  share,
  slices,
  slotAt,
  stepPoints,
  STEPS_FRAME,
} from './geometry';

describe('percent and share', () => {
  it('rounds a part of a total to a whole per cent', () => {
    expect(percent(352, 396)).toBe(89);
    expect(percent(1, 3)).toBe(33);
    expect(percent(41, 78)).toBe(53);
  });

  it('is 0 when there is no total', () => {
    expect(percent(5, 0)).toBe(0);
    expect(percent(0, 0)).toBe(0);
    expect(share(5, 0)).toBe(0);
  });

  it('lets a per cent pass 100 but never a bar', () => {
    expect(percent(110, 100)).toBe(110);
    expect(share(110, 100)).toBe(100);
    expect(share(25, 100)).toBe(25);
  });

  it('draws nothing for a value below zero', () => {
    expect(share(-5, 100)).toBe(0);
  });

  it('clamps', () => {
    expect(clamp(5, 0, 3)).toBe(3);
    expect(clamp(-1, 0, 3)).toBe(0);
    expect(clamp(2, 0, 3)).toBe(2);
  });
});

describe('slices', () => {
  it('cuts one full turn into the parts, in order', () => {
    const [a, b, c] = slices([50, 25, 25]);
    expect(a).toEqual({ from: 0, to: 0.5, percent: 50 });
    expect(b).toEqual({ from: 0.5, to: 0.75, percent: 25 });
    expect(c).toEqual({ from: 0.75, to: 1, percent: 25 });
  });

  it('gives one part the whole turn', () => {
    expect(slices([7])).toEqual([{ from: 0, to: 1, percent: 100 }]);
  });

  it('gives no part any room when the total is zero', () => {
    expect(slices([0, 0])).toEqual([
      { from: 0, to: 0, percent: 0 },
      { from: 0, to: 0, percent: 0 },
    ]);
    expect(slices([])).toEqual([]);
  });

  it('counts a value below zero as nothing', () => {
    expect(slices([-4, 8])).toEqual([
      { from: 0, to: 0, percent: 0 },
      { from: 0, to: 1, percent: 100 },
    ]);
  });
});

describe('arcPath', () => {
  it('starts at the top and goes clockwise', () => {
    expect(ringPoint(96, 0)).toEqual([100, 4]);
    expect(ringPoint(96, 0.25)).toEqual([196, 100]);
    expect(ringPoint(96, 0.5)).toEqual([100, 196]);
  });

  it('draws a slice of a ring: out along the rim, back along the hole', () => {
    expect(arcPath(0, 0.25, 96, 62)).toBe('M100 4A96 96 0 0 1 196 100L162 100A62 62 0 0 0 100 38Z');
  });

  it('draws a slice of a pie from the centre', () => {
    expect(arcPath(0, 0.25, 96, 0)).toBe('M100 100L100 4A96 96 0 0 1 196 100Z');
  });

  it('takes the long way round for more than half', () => {
    expect(arcPath(0, 0.75, 96, 0)).toBe('M100 100L100 4A96 96 0 1 1 4 100Z');
  });

  it('draws a whole ring as two half turns, with the hole cut the other way', () => {
    expect(arcPath(0, 1, 96, 62)).toBe(
      'M100 4A96 96 0 1 1 100 196A96 96 0 1 1 100 4Z' +
        'M100 38A62 62 0 1 0 100 162A62 62 0 1 0 100 38Z',
    );
    expect(arcPath(0, 1, 96, 0)).toBe('M100 4A96 96 0 1 1 100 196A96 96 0 1 1 100 4Z');
  });

  it('draws nothing for a part with nothing in it', () => {
    expect(arcPath(0.4, 0.4)).toBe('');
    expect(arcPath(0, 0)).toBe('');
  });

  it('draws the one part of a total as a whole ring', () => {
    const [only] = slices([12]);
    expect(only && arcPath(only.from, only.to, 96, 62)).toContain('A62 62 0 1 0');
  });
});

describe('columnsTop', () => {
  it('leaves headroom above the tallest column', () => {
    expect(columnsTop([8, 6, 25])).toBeCloseTo(28);
  });

  it('makes room for the limit line when it is the highest thing', () => {
    expect(columnsTop([352, 359], 396)).toBeCloseTo(443.52);
  });

  it('keeps a value above the limit, and the limit, inside the chart', () => {
    const top = columnsTop([352, 420], 396);
    expect(top).toBeCloseTo(470.4);
    expect(share(420, top)).toBeLessThan(100);
    expect(share(396, top)).toBeLessThan(share(420, top));
  });

  it('is 0 with nothing to draw, and then every column is flat', () => {
    expect(columnsTop([])).toBe(0);
    expect(columnsTop([0, 0])).toBe(0);
    expect(share(0, columnsTop([0, 0]))).toBe(0);
  });

  it('stops a column at the top when the chart is given a lower one', () => {
    expect(share(120, 100)).toBe(100);
  });
});

describe('niceTicks', () => {
  it('steps in round amounts to just past the top', () => {
    expect(niceTicks(30_400_000)).toEqual({
      step: 5_000_000,
      max: 35_000_000,
      ticks: [0, 5_000_000, 10_000_000, 15_000_000, 20_000_000, 25_000_000, 30_000_000, 35_000_000],
    });
    expect(niceTicks(7_200_000).ticks).toEqual([0, 2_000_000, 4_000_000, 6_000_000, 8_000_000]);
  });

  it('ends on the top when the top is already round', () => {
    expect(niceTicks(100)).toEqual({ step: 20, max: 100, ticks: [0, 20, 40, 60, 80, 100] });
  });

  it('uses 2.5 where it fits best', () => {
    expect(niceTicks(15).step).toBe(2.5);
  });

  it('copes with amounts smaller than one', () => {
    expect(niceTicks(0.3, 3)).toEqual({ step: 0.1, max: 0.3, ticks: [0, 0.1, 0.2, 0.3] });
  });

  it('has only the floor when there is nothing to show', () => {
    expect(niceTicks(0)).toEqual({ step: 0, max: 0, ticks: [0] });
    expect(niceTicks(-5)).toEqual({ step: 0, max: 0, ticks: [0] });
    expect(niceTicks(Number.NaN)).toEqual({ step: 0, max: 0, ticks: [0] });
  });

  it('never has more steps than asked for', () => {
    for (const top of [1, 7, 13, 99, 101, 6_200_000, 19_900_000, 123_456_789]) {
      const { ticks, max } = niceTicks(top, 7);
      expect(ticks.length - 1).toBeLessThanOrEqual(7);
      expect(max).toBeGreaterThanOrEqual(top);
    }
  });
});

describe('the stepped line', () => {
  const x = scaleX(STEPS_FRAME, 4);
  const y = scaleY(STEPS_FRAME, 100);

  it('spreads the slots across the plot, inside the margins', () => {
    expect(x(0)).toBe(64);
    expect(x(4)).toBe(706);
    expect(x(1)).toBe(224.5);
  });

  it('puts 0 on the floor and the largest value at the top', () => {
    expect(y(0)).toBe(320);
    expect(y(100)).toBe(16);
    expect(y(50)).toBe(168);
  });

  it('keeps everything on the floor when there is no scale', () => {
    expect(scaleY(STEPS_FRAME, 0)(50)).toBe(320);
  });

  it('does not divide by zero slots', () => {
    expect(scaleX(STEPS_FRAME, 0)(0)).toBe(64);
  });

  it('steps up at the start of each day and stays level to its end', () => {
    expect(stepPoints([50, 50, 100], x, y)).toEqual([
      [64, 320],
      [64, 168],
      [224.5, 168],
      [224.5, 168],
      [385, 168],
      [385, 16],
      [545.5, 16],
    ]);
  });

  it('ends where the total stands now', () => {
    expect(stepPoints([50, 100], x, y).at(-1)).toEqual([385, 16]);
  });

  it('has no points for an empty series', () => {
    expect(stepPoints([], x, y)).toEqual([]);
    expect(linePath([])).toBe('');
  });

  it('joins the points into a path', () => {
    expect(linePath(stepPoints([100], x, y))).toBe('M64 320L64 16L224.5 16');
  });
});

describe('slotAt', () => {
  // A box 720 px wide at the left edge of the window is drawn 1 to 1.
  it('finds the day under the pointer', () => {
    expect(slotAt(70, 0, 720, 4)).toBe(0);
    expect(slotAt(230, 0, 720, 4)).toBe(1);
    expect(slotAt(700, 0, 720, 4)).toBe(3);
  });

  it('allows for where the box is and how wide it is drawn', () => {
    expect(slotAt(100 + 115, 100, 360, 4)).toBe(1);
  });

  it('stays on a real day over the margins', () => {
    expect(slotAt(10, 0, 720, 4)).toBe(0);
    expect(slotAt(719, 0, 720, 4)).toBe(3);
    expect(slotAt(-50, 0, 720, 4)).toBe(0);
    expect(slotAt(5000, 0, 720, 4)).toBe(3);
  });

  it('is 0 when there is nothing to measure', () => {
    expect(slotAt(300, 0, 0, 4)).toBe(0);
    expect(slotAt(300, 0, 720, 0)).toBe(0);
  });
});

describe('funnelPaths', () => {
  it('draws one band for each stage', () => {
    expect(funnelPaths([412, 188, 96, 78, 41])).toHaveLength(5);
    expect(funnelPaths([])).toEqual([]);
  });

  it('starts the first band at full height and narrows it to the next stage', () => {
    expect(funnelPaths([100, 50])[0]).toBe(
      'M0 0C198 0 162 47.5 357 47.5V142.5C162 142.5 198 190 0 190Z',
    );
  });

  it('keeps the last band level', () => {
    expect(funnelPaths([100, 50])[1]).toBe(
      'M360 47.5C558 47.5 522 47.5 717 47.5V142.5C522 142.5 558 142.5 360 142.5Z',
    );
  });

  it('still shows a stage with nobody left, and a funnel of zeros', () => {
    expect(funnelPaths([100, 0])[1]).toContain('M360 90C');
    expect(funnelPaths([0, 0])[0]).toBe('M0 90C198 90 162 90 357 90V100C162 100 198 100 0 100Z');
  });
});

describe('heatStep', () => {
  it('goes from 1 for a quiet hour to 5 for a full one', () => {
    expect([0, 34, 35, 54, 55, 74, 75, 89, 90, 100].map(heatStep)).toEqual([
      1, 1, 2, 2, 3, 3, 4, 4, 5, 5,
    ]);
  });
});

describe('dayPosition', () => {
  it('reads an hour as a distance along the day', () => {
    expect(dayPosition(9, 9, 18)).toBe(0);
    expect(dayPosition(13.5, 9, 18)).toBe(50);
    expect(dayPosition(10.35, 9, 18)).toBe(15);
    expect(dayPosition(18, 9, 18)).toBe(100);
  });

  it('is 0 for a day with no length', () => {
    expect(dayPosition(10, 9, 9)).toBe(0);
  });
});

describe('placeTip', () => {
  it('sits centred above the pointer', () => {
    expect(placeTip(500, 400, 200, 50, 1000, 800)).toEqual({ left: 400, top: 336 });
  });

  it('drops below the pointer when there is no room above', () => {
    expect(placeTip(500, 40, 200, 50, 1000, 800)).toEqual({ left: 400, top: 58 });
  });

  it('stays 8 px inside the left and right edges', () => {
    expect(placeTip(20, 400, 200, 50, 1000, 800).left).toBe(8);
    expect(placeTip(990, 400, 200, 50, 1000, 800).left).toBe(792);
  });

  it('stays inside a window that is too short for it either way', () => {
    expect(placeTip(100, 30, 200, 50, 1000, 70).top).toBe(12);
  });

  it('keeps its left edge in view when it is wider than the window', () => {
    expect(placeTip(100, 400, 400, 50, 320, 800).left).toBe(8);
  });
});
