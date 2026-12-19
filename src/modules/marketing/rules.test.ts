import { describe, expect, it } from 'vitest';
import {
  costEach,
  countOf,
  funnelSteps,
  inHundred,
  judgeAds,
  periodOf,
  periodRange,
  timesBack,
  whatToDo,
  type AdFigures,
  type SourceFigures,
} from './rules';

const RUPEE = 100;

/** An ad with its spend and package value given in rupees. */
function anAd(name: string, spend: number, chats: number, paid: number, value: number): AdFigures {
  return {
    id: name,
    name,
    campaign: 'Any',
    spendPaise: spend * RUPEE,
    valuePaise: value * RUPEE,
    chats,
    qualified: Math.min(chats, paid * 3),
    booked: Math.min(chats, paid * 2),
    cameIn: paid,
    paid,
  };
}

function aSource(
  source: SourceFigures['source'],
  leads: number,
  paid: number,
  value: number,
): SourceFigures {
  return { source, leads, paid, valuePaise: value * RUPEE };
}

const KNEE = anAd('Knee pain', 94_000, 513, 43, 839_000);
const RUN = anAd('New season', 109_000, 545, 41, 561_000);
const DESK = anAd('Back pain', 96_000, 407, 20, 412_000);
const MASSAGE = anAd('Massage offer', 21_000, 26, 0, 0);

describe('the period', () => {
  it('reads 7, 30 and 90 from the address and falls back to 30', () => {
    expect(periodOf('7')).toBe(7);
    expect(periodOf('30')).toBe(30);
    expect(periodOf('60')).toBe(60);
    expect(periodOf(undefined)).toBe(30);
    expect(periodOf('')).toBe(30);
    expect(periodOf('14')).toBe(30);
    expect(periodOf('7 days')).toBe(30);
  });

  it('is whole days in India ending today', () => {
    // 20:00 UTC on the 17th is already 01:30 on the 18th in India.
    const range = periodRange(30, new Date('2026-12-17T20:00:00Z'));
    expect(range.to).toBe('2026-12-18');
    expect(range.from).toBe('2026-11-19');
    expect(range.start.toISOString()).toBe('2026-11-18T18:30:00.000Z');
    expect(range.end.toISOString()).toBe('2026-12-18T18:30:00.000Z');
  });

  it('counts today as one of the days', () => {
    const range = periodRange(7, new Date('2026-12-18T06:00:00Z'));
    expect([range.from, range.to]).toEqual(['2026-12-12', '2026-12-18']);
    expect((range.end.getTime() - range.start.getTime()) / 86_400_000).toBe(7);
  });
});

describe('the sums', () => {
  it('divides spend by people, to the nearest rupee', () => {
    expect(costEach(9_379_000, 43)).toBe(218_100);
    expect(costEach(100_000, 3)).toBe(33_300);
    // Exactly half a rupee rounds up.
    expect(costEach(500, 2)).toBe(300);
    expect(costEach(0, 5)).toBe(0);
  });

  it('has no cost when there is nobody to divide by', () => {
    expect(costEach(9_379_000, 0)).toBeNull();
  });

  it('gives the return to one decimal place, and none without spend', () => {
    expect(timesBack(83_920_000, 9_379_000)).toBe(8.9);
    expect(timesBack(0, 2_139_000)).toBe(0);
    expect(timesBack(150, 1_000)).toBe(0.2);
    expect(timesBack(5_000, 0)).toBeNull();
  });

  it('counts in every hundred without dividing by nothing', () => {
    expect(inHundred(56, 184)).toBe(30);
    expect(inHundred(0, 0)).toBe(0);
  });

  it('writes counts in words', () => {
    expect(countOf(1, 'paying client')).toBe('1 paying client');
    expect(countOf(1491, 'person', 'people')).toBe('1,491 people');
    expect(countOf(0, 'chat')).toBe('no chats');
  });

  it('prices each step of the funnel from the spend', () => {
    const steps = funnelSteps({
      spendPaise: 32_113_000,
      valuePaise: 181_240_000,
      chats: 1491,
      qualified: 398,
      booked: 173,
      cameIn: 117,
      paid: 0,
    });
    expect(steps.map((step) => step.name)).toEqual([
      'Started a chat',
      'Good fit',
      'Booked',
      'Came in',
      'Paid',
    ]);
    expect(steps.map((step) => step.people)).toEqual([1491, 398, 173, 117, 0]);
    expect(steps.map((step) => step.eachPaise)).toEqual([21_500, 80_700, 185_600, 274_500, null]);
  });
});

describe('a verdict on each ad', () => {
  it('names the best, the fair, the poor and the one nobody bought from', () => {
    const judged = judgeAds([DESK, MASSAGE, RUN, KNEE]);
    expect(judged.map((item) => [item.name, item.verdict])).toEqual([
      ['Knee pain', 'best'],
      ['New season', 'fair'],
      ['Back pain', 'poor'],
      ['Massage offer', 'none'],
    ]);
    expect(judged[0]?.clientCostPaise).toBe(218_600);
    expect(judged[0]?.timesBack).toBe(8.9);
    expect(judged[3]?.clientCostPaise).toBeNull();
    expect(judged[3]?.timesBack).toBe(0);
  });

  it('calls an ad poor only from one and a half times the best cost', () => {
    const best = anAd('Best', 10_000, 50, 10, 100_000); // ₹1,000 a client
    const near = anAd('Near', 14_900, 50, 10, 100_000); // ₹1,490
    const edge = anAd('Edge', 15_000, 50, 10, 100_000); // ₹1,500
    expect(judgeAds([best, near, edge]).map((item) => item.verdict)).toEqual([
      'best',
      'fair',
      'poor',
    ]);
  });

  it('does not compare an ad with itself', () => {
    expect(judgeAds([KNEE]).map((item) => item.verdict)).toEqual(['alone']);
  });

  it('says so when no money is recorded against an ad', () => {
    const free = anAd('QR code', 0, 4, 1, 12_000);
    const judged = judgeAds([free, KNEE, DESK]);
    expect(judged.map((item) => [item.name, item.verdict])).toEqual([
      ['Knee pain', 'best'],
      ['Back pain', 'poor'],
      ['QR code', 'unpaid'],
    ]);
    expect(judged[2]?.timesBack).toBeNull();
  });

  it('has only "no buyers" to say when nobody bought from any ad', () => {
    const judged = judgeAds([anAd('One', 5_000, 12, 0, 0), anAd('Two', 9_000, 30, 0, 0)]);
    expect(judged.map((item) => item.verdict)).toEqual(['none', 'none']);
  });

  it('gives nothing for no ads', () => {
    expect(judgeAds([])).toEqual([]);
  });
});

describe('what to do', () => {
  const sources = [
    aSource('meta_ad', 1491, 104, 1_812_400),
    aSource('google', 124, 37, 769_100),
    aSource('referral', 184, 56, 937_900),
    aSource('walk_in', 88, 26, 459_400),
  ];

  it('says three things, each with its working, when the figures are clear', () => {
    const advice = whatToDo(judgeAds([KNEE, RUN, DESK, MASSAGE]), sources);
    expect(advice.map((item) => item.key)).toEqual(['move', 'pause', 'push']);

    const [move, pause, push] = advice;
    expect(move?.say).toBe('Move budget from "Back pain" to "Knee pain".');
    expect(move?.why).toBe('A new client costs ₹4,800 on the first and ₹2,186 on the second.');
    expect(move?.working).toEqual([
      '"Back pain": ₹96,000 spent ÷ 20 paying clients = ₹4,800 each.',
      '"Knee pain": ₹94,000 spent ÷ 43 paying clients = ₹2,186 each.',
      'At ₹2,186 a client, the ₹96,000 spent on "Back pain" pays for about 43 clients, not 20.',
    ]);

    expect(pause?.say).toBe('Pause "Massage offer".');
    expect(pause?.why).toBe('It spent ₹21,000, brought 26 chats and nobody bought.');
    expect(pause?.working).toEqual([
      '"Massage offer": ₹21,000 spent, 26 chats, no paying clients.',
      'On "Knee pain" a client costs ₹2,186, so ₹21,000 there pays for about 9 clients.',
    ]);

    expect(push?.say).toBe('Start a referral push.');
    expect(push?.why).toBe(
      'Referrals brought 56 paying clients and ₹9,37,900 of packages with no ad spend.',
    );
    expect(push?.working).toEqual([
      'Referral: 56 of 184 people became paying clients, 30 in every 100.',
      'Meta ads: 104 of 1,491 people, 7 in every 100.',
      'No ad spend is recorded against this source.',
    ]);
  });

  it('moves budget away from the dearest ad when two are poor', () => {
    const worse = anAd('Worse', 90_000, 300, 10, 100_000);
    const [move] = whatToDo(judgeAds([KNEE, DESK, worse]), []);
    expect(move?.say).toBe('Move budget from "Worse" to "Knee pain".');
  });

  it('has nothing to say when the ads cost about the same', () => {
    expect(whatToDo(judgeAds([KNEE, RUN]), [])).toEqual([]);
  });

  it('has nothing to say with one ad, no ads, or no buyers anywhere', () => {
    expect(whatToDo(judgeAds([KNEE]), [])).toEqual([]);
    expect(whatToDo(judgeAds([]), [])).toEqual([]);
    expect(whatToDo(judgeAds([MASSAGE, anAd('Other', 8_000, 40, 0, 0)]), [])).toEqual([]);
  });

  it('does not pause an ad that has spent less than one client costs elsewhere', () => {
    const young = anAd('New this week', 1_500, 6, 0, 0);
    const advice = whatToDo(judgeAds([KNEE, RUN, young]), []);
    expect(advice).toEqual([]);
  });

  it('pauses the ad that has spent the most when several sold nothing', () => {
    const other = anAd('Other', 30_000, 10, 0, 0);
    const advice = whatToDo(judgeAds([KNEE, RUN, MASSAGE, other]), []);
    expect(advice.map((item) => item.say)).toEqual(['Pause "Other".']);
  });

  it('does not push a source that wins clients no more often than the ads do', () => {
    const advice = whatToDo(
      [],
      [aSource('meta_ad', 100, 30, 300_000), aSource('google', 100, 30, 300_000)],
    );
    expect(advice).toEqual([]);
  });

  it('does not push a source that won nobody', () => {
    expect(
      whatToDo([], [aSource('meta_ad', 100, 5, 50_000), aSource('referral', 12, 0, 0)]),
    ).toEqual([]);
  });

  it('pushes the free source with the most paying clients, even with no ads at all', () => {
    const [push, ...rest] = whatToDo(
      [],
      [aSource('instagram', 40, 9, 90_000), aSource('walk_in', 50, 12, 150_000)],
    );
    expect(rest).toEqual([]);
    expect(push?.say).toBe('Make more of people walking in.');
    expect(push?.why).toBe(
      'Walk-ins brought 12 paying clients and ₹1,50,000 of packages with no ad spend.',
    );
    expect(push?.working).toEqual([
      'Walk-in: 12 of 50 people became paying clients, 24 in every 100.',
      'No ad spend is recorded against this source.',
    ]);
  });
});
