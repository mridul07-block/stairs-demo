import { describe, expect, it } from 'vitest';
import {
  changeWords,
  foldParts,
  heatGrid,
  lastMonthStart,
  monthMoney,
  OTHER_KEY,
  riskRows,
  runningTotal,
  shareOut,
  visitsPlanned,
  type RiskInput,
} from './rules';

describe('today', () => {
  it('counts every visit that was not cancelled', () => {
    expect(
      visitsPlanned({ done: 53, here: 23, toCome: 80, late: 52, missed: 5, cancelled: 16 }),
    ).toBe(213);
  });
});

describe('money, day by day', () => {
  it('adds up day after day and fills the days with nothing', () => {
    const days = runningTotal(
      [
        { day: '2026-12-01', paise: 500 },
        { day: '2026-12-03', paise: 250 },
        { day: '2026-12-03', paise: 50 },
      ],
      '2026-12-01',
      '2026-12-04',
    );
    expect(days.map((day) => day.sum)).toEqual([500, 500, 800, 800]);
    expect(days.map((day) => day.paise)).toEqual([500, 0, 300, 0]);
  });

  it('finds the first day of the month before, across a new year too', () => {
    expect(lastMonthStart('2026-12-18')).toBe('2026-11-01');
    expect(lastMonthStart('2027-01-05')).toBe('2026-12-01');
    expect(lastMonthStart('2027-03-31')).toBe('2027-02-01');
  });

  it('sets this month against the same days of last month', () => {
    const month = monthMoney(
      [
        { day: '2026-11-01', paise: 1000 },
        { day: '2026-11-02', paise: 1000 },
        { day: '2026-11-20', paise: 5000 },
        { day: '2026-12-01', paise: 1500 },
        { day: '2026-12-02', paise: 900 },
      ],
      '2026-12-02',
    );
    expect(month.nowPaise).toBe(2400);
    expect(month.sameDaysPaise).toBe(2000);
    expect(month.changePct).toBe(20);
    expect(month.now).toHaveLength(2);
    expect(month.before).toHaveLength(30);
    expect(month.before.at(-1)?.sum).toBe(7000);
  });

  it('uses all of a shorter last month when today is past its last day', () => {
    const month = monthMoney(
      [
        { day: '2027-02-28', paise: 400 },
        { day: '2027-03-30', paise: 600 },
      ],
      '2027-03-30',
    );
    expect(month.sameDaysPaise).toBe(400);
    expect(month.changePct).toBe(50);
  });

  it('makes no comparison when last month had nothing', () => {
    const month = monthMoney([{ day: '2026-12-02', paise: 900 }], '2026-12-02');
    expect(month.changePct).toBeNull();
    expect(changeWords(month.changePct)).toMatch(/Nothing came in/);
  });

  it('says more, less or the same in plain words', () => {
    expect(changeWords(12)).toBe('12% more than the same days last month');
    expect(changeWords(-7)).toBe('7% less than the same days last month');
    expect(changeWords(0)).toBe('The same as the same days last month');
  });
});

describe('where the money comes from', () => {
  it('shares out fractions so the parts still add up to the total', () => {
    const whole = shareOut([333.4, 333.3, 333.3], 1000);
    expect(whole.reduce((sum, paise) => sum + paise, 0)).toBe(1000);
    expect(whole).toEqual([334, 333, 333]);
  });

  it('keeps five parts or fewer as they are, biggest first', () => {
    const parts = foldParts([
      { key: 'massage', name: 'Sports massage', paise: 200 },
      { key: 'physio', name: 'Physiotherapy', paise: 900 },
      { key: 'strength', name: 'Strength', paise: 0 },
    ]);
    expect(parts.map((part) => part.key)).toEqual(['physio', 'massage']);
  });

  it('folds the smallest into "Other" when there are more than five', () => {
    const parts = foldParts([
      { key: 'a', name: 'A', paise: 600 },
      { key: 'b', name: 'B', paise: 500 },
      { key: 'c', name: 'C', paise: 400 },
      { key: 'd', name: 'D', paise: 300 },
      { key: 'e', name: 'E', paise: 200 },
      { key: 'f', name: 'F', paise: 100 },
    ]);
    expect(parts.map((part) => part.key)).toEqual(['a', 'b', 'c', 'd', OTHER_KEY]);
    expect(parts.at(-1)?.paise).toBe(300);
    expect(parts.reduce((sum, part) => sum + part.paise, 0)).toBe(2100);
  });

  it('always puts money that belongs to no service under "Other"', () => {
    const parts = foldParts([
      { key: 'physio', name: 'Physiotherapy', paise: 900 },
      { key: OTHER_KEY, name: 'Other', paise: 50 },
    ]);
    expect(parts).toEqual([
      { key: 'physio', name: 'Physiotherapy', paise: 900 },
      { key: OTHER_KEY, name: 'Other', paise: 50 },
    ]);
  });
});

describe('which hours are full', () => {
  it('lays the hours out from the first rostered hour to the last', () => {
    const grid = heatGrid([
      { weekday: 1, hour: 9, bookedMin: 90, availableMin: 120 },
      { weekday: 1, hour: 11, bookedMin: 30, availableMin: 120 },
      { weekday: 6, hour: 10, bookedMin: 120, availableMin: 120 },
    ]);
    expect(grid.hours).toEqual([9, 10, 11]);
    expect(grid.values[0]?.[0]).toBe(75);
    expect(grid.values[0]?.[1]).toBeUndefined();
    expect(grid.values[0]?.[2]).toBe(25);
    expect(grid.values[5]?.[1]).toBe(100);
    expect(grid.fullest).toEqual({ weekday: 6, hour: 10, pct: 100 });
    expect(grid.quietest).toEqual({ weekday: 1, hour: 11, pct: 25 });
  });

  it('leaves out hours nobody is rostered for, and Sundays', () => {
    const grid = heatGrid([
      { weekday: 2, hour: 9, bookedMin: 60, availableMin: 0 },
      { weekday: 7, hour: 9, bookedMin: 60, availableMin: 60 },
    ]);
    expect(grid).toEqual({ hours: [], values: [], fullest: null, quietest: null });
  });

  it('never shows more than 100% full', () => {
    const grid = heatGrid([{ weekday: 3, hour: 14, bookedMin: 150, availableMin: 120 }]);
    expect(grid.values[2]?.[0]).toBe(100);
  });
});

describe('money at risk', () => {
  const input: RiskInput = {
    today: '2026-12-18',
    ending: { count: 14, paise: 18_600_000, days: 14 },
    quiet: { count: 1, paise: 1_350_000, days: 21 },
    fees: { count: 19, paise: 1_140_000, oldestDay: '2026-12-02' },
    leads: { count: 6, waited: '4 hrs' },
  };

  it('always gives the same four lines in the same order', () => {
    expect(riskRows(input).map((row) => row.key)).toEqual(['ending', 'quiet', 'fees', 'leads']);
  });

  it('gives each line a count, an amount and one thing to do', () => {
    const [ending, quiet, fees, leads] = riskRows(input);
    expect(ending?.title).toBe('14 packages end in the next 14 days');
    expect(ending?.amountPaise).toBe(18_600_000);
    expect(ending?.action?.href).toBe('/packages?show=ending');
    expect(quiet?.title).toBe('1 package gone quiet');
    expect(quiet?.why).toContain('21 days');
    expect(fees?.title).toBe('19 fees not collected');
    expect(fees?.action?.href).toBe('/clients?show=owing');
    expect(leads?.title).toBe('6 leads are waiting for a reply');
    expect(leads?.why).toContain('4 hrs');
  });

  it('never puts an amount on leads', () => {
    expect(riskRows(input).find((row) => row.key === 'leads')?.amountPaise).toBeNull();
  });

  it('says so plainly, with no button, when there is nothing to act on', () => {
    const rows = riskRows({
      today: '2026-12-18',
      ending: { count: 0, paise: 0, days: 14 },
      quiet: { count: 0, paise: 0, days: 21 },
      fees: { count: 0, paise: 0, oldestDay: null },
      leads: { count: 0, waited: null },
    });
    for (const row of rows) {
      expect(row.action).toBeNull();
      expect(row.amountPaise).toBeNull();
    }
    expect(rows[0]?.title).toBe('No package ends in the next 14 days');
    expect(rows[3]?.title).toBe('Every lead has an answer');
  });
});
