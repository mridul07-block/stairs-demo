import { describe, expect, it } from 'vitest';
import {
  ago,
  answeredAll,
  canHandBack,
  canLose,
  canTakeOver,
  foldSources,
  lostReasonOf,
  LOST_REASON_MAX,
  moveProblem,
  nextByHand,
  percent,
  periodOf,
  periodStart,
  reopenedStage,
  span,
  stageOf,
  STAGES,
  type LeadStage,
} from './rules';

const PATH: LeadStage[] = ['new', 'qualified', 'booked', 'came_in'];

describe('moving a lead by hand', () => {
  it('lets a lead move forward, one stage or several', () => {
    expect(moveProblem('new', 'qualified')).toBeNull();
    expect(moveProblem('new', 'booked')).toBeNull();
    expect(moveProblem('qualified', 'came_in')).toBeNull();
    expect(moveProblem('booked', 'came_in')).toBeNull();
  });

  it('never lets a lead move backward or stay where it is', () => {
    for (const [at, from] of PATH.entries()) {
      for (const to of PATH.slice(0, at + 1)) {
        expect(moveProblem(from, to)).toBe('A lead can only move forward.');
      }
    }
  });

  it('never sets "Bought" by hand, from any stage: only a sale does', () => {
    for (const from of STAGES) {
      expect(moveProblem(from, 'bought')).toMatch(/package is sold/);
    }
  });

  it('sends "Lost" down its own path, where a reason is asked for', () => {
    for (const from of STAGES) expect(moveProblem(from, 'lost')).toMatch(/reason/);
  });

  it('holds a lost lead still until it is reopened, and a bought one for good', () => {
    expect(moveProblem('lost', 'qualified')).toMatch(/Reopen/);
    expect(moveProblem('lost', 'came_in')).toMatch(/Reopen/);
    expect(moveProblem('bought', 'came_in')).toMatch(/already bought/);
  });

  it('offers the one next stage, and none where the next is a sale', () => {
    expect(nextByHand('new')).toBe('qualified');
    expect(nextByHand('qualified')).toBe('booked');
    expect(nextByHand('booked')).toBe('came_in');
    expect(nextByHand('came_in')).toBeNull();
    expect(nextByHand('bought')).toBeNull();
    expect(nextByHand('lost')).toBeNull();
  });
});

describe('losing and reopening', () => {
  it('lets any lead that has not bought be marked lost, once', () => {
    expect(PATH.map(canLose)).toEqual([true, true, true, true]);
    expect(canLose('bought')).toBe(false);
    expect(canLose('lost')).toBe(false);
  });

  it('needs a real reason', () => {
    expect(lostReasonOf('')).toBeNull();
    expect(lostReasonOf('   ')).toBeNull();
    expect(lostReasonOf('x')).toBeNull();
    expect(lostReasonOf('  Price  ')).toBe('Price');
    expect(lostReasonOf('Too  far\n from a branch')).toBe('Too far from a branch');
    expect(lostReasonOf('a'.repeat(LOST_REASON_MAX))).toHaveLength(LOST_REASON_MAX);
    expect(lostReasonOf('a'.repeat(LOST_REASON_MAX + 1))).toBeNull();
  });

  it('reopens to "Qualified" when all four questions were answered, otherwise to "New"', () => {
    const all = { wants: 'Massage', branchId: 'b', howSoon: 'This week', beenBefore: false };
    expect(answeredAll(all)).toBe(true);
    expect(reopenedStage(all)).toBe('qualified');
    expect(reopenedStage({ ...all, beenBefore: null })).toBe('new');
    expect(reopenedStage({ ...all, wants: null })).toBe('new');
    expect(reopenedStage({ ...all, branchId: null })).toBe('new');
    expect(reopenedStage({ ...all, howSoon: null })).toBe('new');
  });
});

describe('who answers a chat', () => {
  it('lets a person take a chat from the assistant, a closed chat, or a colleague', () => {
    expect(canTakeOver({ state: 'bot', assignedStaffId: null }, 'me')).toBe(true);
    expect(canTakeOver({ state: 'closed', assignedStaffId: null }, 'me')).toBe(true);
    expect(canTakeOver({ state: 'staff', assignedStaffId: 'someone' }, 'me')).toBe(true);
  });

  it('lets a person pick up a chat that asked for a person and has nobody yet', () => {
    expect(canTakeOver({ state: 'staff', assignedStaffId: null }, 'me')).toBe(true);
  });

  it('does not let a person take the chat they already hold', () => {
    expect(canTakeOver({ state: 'staff', assignedStaffId: 'me' }, 'me')).toBe(false);
  });

  it('hands back only a chat a person holds', () => {
    expect(canHandBack('staff')).toBe(true);
    expect(canHandBack('bot')).toBe(false);
    expect(canHandBack('closed')).toBe(false);
  });
});

describe('what is in the address', () => {
  it('reads the period, falling back to 14 days', () => {
    expect(periodOf(undefined)).toBe(14);
    expect(periodOf('30')).toBe(30);
    expect(periodOf('60')).toBe(60);
    expect(periodOf('7')).toBe(14);
    expect(periodOf('all')).toBe(14);
  });

  it('reads a stage, or nothing', () => {
    expect(stageOf('came_in')).toBe('came_in');
    expect(stageOf('Came in')).toBeNull();
    expect(stageOf(undefined)).toBeNull();
  });

  it('starts a period at midnight in India, today included', () => {
    // 18 December, 11:00 in India.
    const now = new Date('2026-12-18T05:30:00Z');
    expect(periodStart(1, now).toISOString()).toBe('2026-12-17T18:30:00.000Z');
    expect(periodStart(14, now).toISOString()).toBe('2026-12-04T18:30:00.000Z');
  });
});

describe('figures', () => {
  it('keeps up to five sources as they are, biggest first, without the empty ones', () => {
    expect(
      foldSources([
        { source: 'google', count: 3 },
        { source: 'meta_ad', count: 10 },
        { source: 'walk_in', count: 0 },
        { source: 'referral', count: 3 },
      ]),
    ).toEqual([
      { name: 'Meta ad', value: 10 },
      { name: 'Google', value: 3 },
      { name: 'Friend or doctor', value: 3 },
    ]);
  });

  it('folds the smallest into "Other" when there are more than five, losing nobody', () => {
    const folded = foldSources([
      { source: 'meta_ad', count: 50 },
      { source: 'referral', count: 20 },
      { source: 'google', count: 15 },
      { source: 'whatsapp', count: 10 },
      { source: 'walk_in', count: 4 },
      { source: 'instagram', count: 1 },
    ]);
    expect(folded).toHaveLength(5);
    expect(folded.map((part) => part.name)).toEqual([
      'Meta ad',
      'Friend or doctor',
      'Google',
      'WhatsApp',
      'Other',
    ]);
    expect(folded[4]?.value).toBe(5);
    expect(folded.reduce((sum, part) => sum + part.value, 0)).toBe(100);
  });

  it('gives a whole percentage, and 0 of nothing', () => {
    expect(percent(1, 3)).toBe(33);
    expect(percent(2, 3)).toBe(67);
    expect(percent(0, 0)).toBe(0);
  });

  it('says how long in a few words', () => {
    expect(span(0)).toBe('just now');
    expect(span(12)).toBe('12 min');
    expect(span(60)).toBe('1 hr');
    expect(span(179)).toBe('2 hrs');
    expect(span(24 * 60)).toBe('1 day');
    expect(span(3 * 24 * 60 + 5)).toBe('3 days');
  });

  it('says how long ago, and never a negative time', () => {
    const now = new Date('2026-12-18T05:30:00Z');
    expect(ago(new Date('2026-12-18T05:26:00Z'), now)).toBe('4 min ago');
    expect(ago(new Date('2026-12-18T05:29:40Z'), now)).toBe('just now');
    expect(ago(new Date('2026-12-18T05:31:00Z'), now)).toBe('just now');
  });
});
