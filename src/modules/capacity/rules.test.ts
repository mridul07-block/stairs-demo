import { describe, expect, it } from 'vitest';
import {
  aimWords,
  averageFigures,
  branchNeed,
  fullPct,
  hoursText,
  notesWords,
  painChange,
  painText,
  painWords,
  rateOf,
  rateText,
  staffNeeded,
  startDials,
  suggest,
  weekNeed,
  type BranchLoad,
  type ForecastBranch,
  type PersonFigures,
} from './rules';

const H = 60;

describe('words and percentages', () => {
  it('writes hours with Indian grouping and the right ending', () => {
    expect(hoursText(60)).toBe('1 hour');
    expect(hoursText(39 * H + 20)).toBe('39 hours');
    expect(hoursText(123_456 * H)).toBe('1,23,456 hours');
  });

  it('gives a whole per cent, and 0 when there is nothing to divide by', () => {
    expect(fullPct(347 * H, 390 * H)).toBe(89);
    expect(fullPct(69 * H, 108 * H)).toBe(64);
    expect(fullPct(10, 0)).toBe(0);
  });

  it('says where a branch stands beside the aim, so colour is never the only clue', () => {
    expect(aimWords(89, 80)).toBe('9 points over the aim');
    expect(aimWords(58, 80)).toBe('22 points under the aim');
    expect(aimWords(81, 80)).toBe('1 point over the aim');
    expect(aimWords(80, 80)).toBe('on the aim');
  });
});

describe('one person', () => {
  it('shows a percentage only when there are enough visits to judge', () => {
    expect(rateOf({ part: 9, of: 10 }, 10)).toBe(90);
    expect(rateOf({ part: 9, of: 9 }, 10)).toBeNull();
    expect(rateOf({ part: 0, of: 0 }, 0)).toBeNull();
    expect(rateText({ part: 131, of: 136 }, 10)).toBe('96%');
    expect(rateText({ part: 3, of: 3 }, 10)).toBe('too few visits');
    expect(rateText({ part: 3, of: 4 }, 5, 'too few clients')).toBe('too few clients');
  });

  it('reads pain change as the average fall per client', () => {
    expect(painChange({ total: 107, clients: 27 }, 5)).toBe(4);
    expect(painText({ total: 107, clients: 27 }, 5)).toBe('4.0 lower');
    expect(painText({ total: -3, clients: 6 }, 5)).toBe('0.5 higher');
    expect(painText({ total: 0, clients: 6 }, 5)).toBe('no change');
    expect(painText({ total: 8, clients: 2 }, 5)).toBeNull();
    expect(painText(null, 5)).toBeNull();
  });
});

describe('the team average', () => {
  const person = (over: Partial<PersonFigures>): PersonFigures => ({
    workedMin: 100 * H,
    clients: 30,
    showUp: { part: 95, of: 100 },
    bookAgain: { part: 24, of: 30 },
    painDrop: { total: 120, clients: 30 },
    notesOnTime: { part: 90, of: 100 },
    ...over,
  });

  it('averages hours and clients per person', () => {
    const average = averageFigures([person({}), person({ workedMin: 50 * H, clients: 11 })]);
    expect(average.workedMin).toBe(75 * H);
    expect(average.clients).toBe(21);
  });

  it('works the rates out over all visits together, so a tiny sample cannot swing them', () => {
    const average = averageFigures([person({}), person({ showUp: { part: 0, of: 2 } })]);
    expect(average.showUp).toEqual({ part: 95, of: 102 });
    expect(rateOf(average.showUp, 10)).toBe(93);
  });

  it('leaves out people without pain scores, and is null when nobody may see them', () => {
    const average = averageFigures([
      person({}),
      person({ painDrop: { total: 0, clients: 0 } }),
      person({ painDrop: { total: 60, clients: 30 } }),
    ]);
    expect(average.painDrop).toEqual({ total: 180, clients: 60 });
    expect(painChange(average.painDrop, 5)).toBe(3);
    expect(averageFigures([person({ painDrop: null })]).painDrop).toBeNull();
  });

  it('is all zeros for an empty team', () => {
    const average = averageFigures([]);
    expect(average.workedMin).toBe(0);
    expect(rateOf(average.showUp, 10)).toBeNull();
    expect(average.painDrop).toBeNull();
  });
});

const branch = (over: Partial<ForecastBranch> = {}): ForecastBranch => ({
  branchId: 'k',
  name: 'Koramangala',
  people: 10,
  weeks: [
    { monday: '2026-12-21', availableMin: 360 * H, bookedMin: 200 * H },
    { monday: '2026-12-28', availableMin: 360 * H, bookedMin: 100 * H },
    { monday: '2027-01-04', availableMin: 360 * H, bookedMin: 0 },
    { monday: '2027-01-11', availableMin: 360 * H, bookedMin: 0 },
  ],
  usualMin: 300 * H,
  leadsPerWeek: 100,
  bookShare: 0.2,
  newClientMinPerWeek: 90,
  ...over,
});

describe('hours needed in a week ahead', () => {
  it('is the usual week when leads stay as they are', () => {
    const week = weekNeed(branch(), 0, { targetPct: 80, leadsChangePct: 0 });
    expect(week.fillMin).toBe(100 * H);
    expect(week.leadsMin).toBe(0);
    expect(week.neededMin).toBe(300 * H);
  });

  it('is what is booked when the week is already fuller than usual', () => {
    const full = branch({ usualMin: 150 * H });
    const week = weekNeed(full, 0, { targetPct: 80, leadsChangePct: 0 });
    expect(week.fillMin).toBe(0);
    expect(week.neededMin).toBe(200 * H);
  });

  it('adds new leads × the share who book × hours per new client, growing week by week', () => {
    // 20% more of 100 leads = 20 leads, a fifth of whom book = 4 clients, 1.5 hours a week each.
    const dials = { targetPct: 80, leadsChangePct: 20 };
    expect(weekNeed(branch(), 0, dials).leadsMin).toBe(6 * H);
    expect(weekNeed(branch(), 0, dials).neededMin).toBe(306 * H);
    expect(weekNeed(branch(), 3, dials).leadsMin).toBe(24 * H);
    expect(weekNeed(branch(), 3, dials).neededMin).toBe(324 * H);
  });

  it('falls with fewer leads, but never below what is already booked', () => {
    const dials = { targetPct: 80, leadsChangePct: -50 };
    expect(weekNeed(branch(), 0, dials).neededMin).toBe(285 * H);
    const busy = branch({ usualMin: 201 * H });
    expect(weekNeed(busy, 0, dials).neededMin).toBe(200 * H);
  });

  it('answers for a week that is not there', () => {
    expect(weekNeed(branch(), 9, { targetPct: 80, leadsChangePct: 0 }).availableMin).toBe(0);
  });
});

describe('staff needed', () => {
  it('is hours needed ÷ (hours per person × target fullness)', () => {
    expect(staffNeeded(288 * H, 36 * H, 80)).toBe(10);
    expect(staffNeeded(288 * H, 36 * H, 100)).toBe(8);
    expect(staffNeeded(288 * H, 0, 80)).toBe(0);
  });

  it('comes from the average week ahead of a branch', () => {
    const need = branchNeed(branch(), { targetPct: 80, leadsChangePct: 0 });
    expect(need.neededMin).toBe(300 * H);
    expect(need.availableMin).toBe(360 * H);
    expect(need.minPerPerson).toBe(36 * H);
    expect(need.fullPct).toBe(83);
    expect(need.staffNeeded).toBeCloseTo(300 / (36 * 0.8), 6);
    expect(need.weeks).toHaveLength(4);
  });

  it('needs more people when the target is lower', () => {
    const at = (targetPct: number) => branchNeed(branch(), { targetPct, leadsChangePct: 0 });
    expect(at(60).staffNeeded).toBeGreaterThan(at(90).staffNeeded);
  });

  it('copes with a branch that has nobody', () => {
    const need = branchNeed(branch({ people: 0, weeks: [] }), { targetPct: 80, leadsChangePct: 0 });
    expect(need.staffNeeded).toBe(0);
    expect(need.fullPct).toBe(0);
  });
});

describe('the suggestion', () => {
  const load = (name: string, needed: number, available: number): BranchLoad => ({
    name,
    neededMin: needed * H,
    availableMin: available * H,
    minPerPerson: 36 * H,
  });
  const koramangala = load('Koramangala', 347, 390);
  const indiranagar = load('Indiranagar', 204, 252);
  const ulsoor = load('Ulsoor', 219, 288);
  const newBel = load('New BEL Road', 69, 108);
  const whitefield = load('Whitefield', 84, 144);

  it('first choice: move hours from the branch with most to spare to the one most short', () => {
    const advice = suggest([koramangala, indiranagar, ulsoor, newBel, whitefield], 80);
    expect(advice.kind).toBe('move');
    // Koramangala should have 347 ÷ 0.8 = 434 hours and has 390: 44 short.
    // Whitefield should have 84 ÷ 0.8 = 105 and has 144: 39 to spare. The smaller is moved.
    expect(advice.say).toBe('Move about 39 hours a week from Whitefield to Koramangala.');
    expect(advice.why).toBe(
      'Koramangala is 44 hours a week short of the 80% aim, and Whitefield has 39 hours a week to spare.',
    );
    expect(advice.working).toHaveLength(6);
    expect(advice.working[0]).toBe(
      'Koramangala: needs 347 hours a week and has 390 hours, so it would be 89% full. To be 80% full it should have 434 hours: 44 hours short.',
    );
    expect(advice.working[4]).toContain('39 hours to spare');
    expect(advice.working[5]).toContain("1.1 of a person's week");
  });

  it('says what is still missing when the spare hours do not cover the gap', () => {
    // Busy should have 500 hours and has 360: 140 short. Quiet can give 400 - 375 = 25.
    const advice = suggest([load('Busy', 400, 360), load('Quiet', 300, 400)], 80, {
      wellUnderPoints: 5,
      smallestGapMin: 360,
    });
    expect(advice.say).toBe('Move about 25 hours a week from Quiet to Busy.');
    expect(advice.why).toBe(
      'Busy is 140 hours a week short of the 80% aim, and Quiet has 25 hours a week to spare, so Busy would still be 115 hours short.',
    );
  });

  it('moves no more than the short branch needs', () => {
    const advice = suggest([load('Busy', 300, 360), load('Empty', 100, 400)], 80);
    expect(advice.say).toBe('Move about 15 hours a week from Empty to Busy.');
  });

  it('second choice: ads where it is empty, when nowhere is short', () => {
    const advice = suggest([ulsoor, newBel, whitefield], 80);
    expect(advice.kind).toBe('ads');
    expect(advice.say).toBe('Run ads for Whitefield.');
    // 80% of 144 hours is 115; 84 are needed, so 31 more would do it.
    expect(advice.why).toBe(
      'It is heading for 58% full, and about 31 more booked hours a week would bring it to 80%.',
    );
  });

  it('third choice: hire, when a branch is short and none is well under the aim', () => {
    const advice = suggest([koramangala, indiranagar, ulsoor], 80);
    expect(advice.kind).toBe('hire');
    expect(advice.say).toBe('Hire 1 more person for Koramangala.');
    expect(advice.why).toBe(
      'It is 44 hours a week short of the 80% aim, and no branch here has hours to spare.',
    );
    expect(advice.working.at(-1)).toBe(
      '44 hours short ÷ 36 hours a week for one person = 1.2, so 1 more person.',
    );
  });

  it('hires several people when the gap is several people wide', () => {
    const advice = suggest([koramangala], 50);
    expect(advice.kind).toBe('hire');
    // 347 ÷ 0.5 = 694 hours; it has 390, so 304 short: 8.4 people.
    expect(advice.say).toBe('Hire 8 more people for Koramangala.');
    expect(advice.why).toBe('It is 304 hours a week short of the 50% aim.');
  });

  it('a manager who sees one branch is never told about another', () => {
    const advice = suggest([whitefield], 80);
    expect(advice.kind).toBe('ads');
    expect(advice.working).toHaveLength(1);
    expect(`${advice.say} ${advice.why} ${advice.working.join(' ')}`).not.toMatch(
      /Koramangala|branch/,
    );
  });

  it('nothing to change when every branch is close to the aim', () => {
    const advice = suggest([indiranagar, ulsoor], 80);
    expect(advice.kind).toBe('none');
    expect(advice.say).toBe('Nothing needs to change.');
    expect(advice.why).toBe('Every branch here is close to the 80% aim.');
    expect(advice.working).toHaveLength(2);
    expect(suggest([ulsoor], 80).why).toBe('Ulsoor is close to the 80% aim.');
  });

  it('ignores a gap too small to act on', () => {
    // Indiranagar should have 255 hours and has 252: 3 short is not worth a move.
    expect(suggest([indiranagar, whitefield], 80).kind).toBe('ads');
    expect(
      suggest([indiranagar, whitefield], 80, { wellUnderPoints: 10, smallestGapMin: 60 }).kind,
    ).toBe('move');
  });

  it('a branch only a little under the aim is not asked to give hours up', () => {
    // Ulsoor is at 76%: under 80, but not by 10 points.
    expect(suggest([koramangala, ulsoor], 80).kind).toBe('hire');
    expect(
      suggest([koramangala, ulsoor], 80, { wellUnderPoints: 4, smallestGapMin: 360 }).kind,
    ).toBe('move');
  });

  it('leaves out a branch with no hours, and says so when there are none at all', () => {
    const advice = suggest([load('Closed', 0, 0)], 80);
    expect(advice.kind).toBe('none');
    expect(advice.why).toBe('There are no rostered hours to judge.');
    expect(advice.working).toEqual([]);
  });

  it('answers at once to the target slider', () => {
    const all = [koramangala, indiranagar, ulsoor, newBel, whitefield];
    expect(suggest(all, 100).kind).toBe('ads');
    expect(suggest(all, 50).kind).toBe('hire');
  });
});

describe('words beside a person', () => {
  const rules = { fewClients: 5, fewVisits: 10 };

  it('writes the pain change, or says why there is none', () => {
    expect(painWords({ painDrop: { total: 21, clients: 10 } }, rules)).toBe('2.1 lower');
    expect(painWords({ painDrop: { total: 6, clients: 3 } }, rules)).toBe('too few visits');
    expect(painWords({ painDrop: { total: 0, clients: 0 } }, rules)).toBe('not recorded');
    expect(painWords({ painDrop: null }, rules)).toBe('not recorded');
  });

  it('says "none expected" for someone whose visits need no note', () => {
    expect(notesWords({ notesOnTime: { part: 0, of: 0 }, workedMin: 600 }, rules)).toBe(
      'none expected',
    );
    expect(notesWords({ notesOnTime: { part: 18, of: 20 }, workedMin: 600 }, rules)).toBe('90%');
    expect(notesWords({ notesOnTime: { part: 0, of: 0 }, workedMin: 0 }, rules)).toBe(
      'too few visits',
    );
  });
});

describe('where the sliders start', () => {
  it('starts at the target from Settings, with as many leads as lately', () => {
    expect(startDials(80)).toEqual({ targetPct: 80, leadsChangePct: 0 });
  });

  it('keeps the target inside what the slider can show', () => {
    expect(startDials(20).targetPct).toBe(50);
    expect(startDials(140).targetPct).toBe(100);
  });
});
