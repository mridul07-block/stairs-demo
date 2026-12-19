import { addDays, atIst, istDay } from '@/lib/ist';
import { rupees } from '@/lib/money';

/**
 * The marketing sums. Nothing here touches the database: the figures come in, and the period
 * edges, the cost of each step, a verdict on each ad and the "what to do" sentences come out.
 */

// ---- The period: whole days in India, ending today ----

export const PERIODS = [7, 30, 60] as const;
export type Period = (typeof PERIODS)[number];
export const DEFAULT_PERIOD: Period = 30;

/** The period named in the address (`?days=30`), or the usual one when it is missing or odd. */
export function periodOf(value: string | undefined): Period {
  const days = Number(value);
  return PERIODS.find((period) => period === days) ?? DEFAULT_PERIOD;
}

export interface PeriodRange {
  days: Period;
  /** The first and last day in India, both counted. */
  from: string;
  to: string;
  /** The same edges as instants: from the first midnight up to, not including, the last one. */
  start: Date;
  end: Date;
}

/** The last `days` whole days in India, today included. */
export function periodRange(days: Period, now: Date): PeriodRange {
  const to = istDay(now);
  const from = addDays(to, -(days - 1));
  return { days, from, to, start: atIst(from), end: atIst(addDays(to, 1)) };
}

// ---- The figures the database gives ----

export const SOURCES = [
  'meta_ad',
  'google',
  'instagram',
  'whatsapp',
  'referral',
  'walk_in',
] as const;
export type Source = (typeof SOURCES)[number];

/** The name of each source on screen, and at the start of a sentence. */
export const SOURCE_NAME: Record<Source, string> = {
  meta_ad: 'Meta ads',
  google: 'Google',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  referral: 'Referral',
  walk_in: 'Walk-in',
};

/** How far people got. Each number counts everyone who reached that step or a later one. */
export interface StepCounts {
  chats: number;
  qualified: number;
  booked: number;
  cameIn: number;
  paid: number;
}

export interface FunnelFigures extends StepCounts {
  spendPaise: number;
  valuePaise: number;
}

export interface AdFigures extends StepCounts {
  /** Empty for chats that came from an ad we no longer have a record of. */
  id: string | null;
  name: string;
  campaign: string | null;
  spendPaise: number;
  valuePaise: number;
}

export interface SourceFigures {
  source: Source;
  leads: number;
  paid: number;
  valuePaise: number;
}

// ---- Sums ----

/** Spend ÷ people, to the nearest rupee, in paise. Null when there is nobody to divide by. */
export function costEach(spendPaise: number, people: number): number | null {
  // One division of whole numbers, so a half rupee always rounds the same way.
  return people > 0 ? Math.round(spendPaise / (people * 100)) * 100 : null;
}

/** Package value ÷ spend, to one decimal place: 8.9 means ₹8.90 sold for each ₹1 spent. */
export function timesBack(valuePaise: number, spendPaise: number): number | null {
  return spendPaise > 0 ? Math.round((valuePaise * 10) / spendPaise) / 10 : null;
}

/** `part` in every hundred of `total`, as a whole number. 0 when there is no total. */
export function inHundred(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

export interface FunnelStep {
  key: keyof StepCounts;
  /** On the chart: "Started a chat". */
  name: string;
  /** After "for each": "chat". */
  one: string;
  people: number;
  /** Ad spend ÷ people at this step. */
  eachPaise: number | null;
}

const STEPS: readonly (readonly [keyof StepCounts, string, string])[] = [
  ['chats', 'Started a chat', 'chat'],
  ['qualified', 'Good fit', 'good fit'],
  ['booked', 'Booked', 'booking'],
  ['cameIn', 'Came in', 'first visit'],
  ['paid', 'Paid', 'paying client'],
];

/** The five steps from first chat to paid, each with what it cost to get one person that far. */
export function funnelSteps(funnel: FunnelFigures): FunnelStep[] {
  return STEPS.map(([key, name, one]) => ({
    key,
    name,
    one,
    people: funnel[key],
    eachPaise: costEach(funnel.spendPaise, funnel[key]),
  }));
}

// ---- A verdict on each ad ----

/**
 * An ad is "poor value" when a client costs at least this many times what one costs on the best
 * ad. STAIRS may want to change it: it belongs in Settings once there is a place for it there.
 */
export const CLEARLY_DEARER = 1.5;

export type Verdict = 'best' | 'fair' | 'poor' | 'none' | 'alone' | 'unpaid';

/** The word shown beside each ad. Colour is never the only clue. */
export const VERDICT_WORD: Record<Verdict, string> = {
  best: 'Best value',
  fair: 'Fair value',
  poor: 'Poor value',
  none: 'No buyers',
  alone: 'Only ad with spend',
  unpaid: 'No spend recorded',
};

export interface JudgedAd extends AdFigures {
  /** Spend ÷ paying clients. Null when nobody bought. */
  clientCostPaise: number | null;
  /** Package value ÷ spend. Null when nothing was spent. */
  timesBack: number | null;
  verdict: Verdict;
}

/**
 * Works out each ad's cost to win one client and its return, and says how it compares:
 * the cheapest client is "best value", one that costs `CLEARLY_DEARER` times as much or more is
 * "poor value", and an ad that was paid for and sold nothing has "no buyers".
 * The cheapest client comes first and ads without buyers last.
 */
export function judgeAds(ads: readonly AdFigures[], dearer = CLEARLY_DEARER): JudgedAd[] {
  const spending = ads.filter((item) => item.spendPaise > 0);
  const costs = spending
    .map((item) => costEach(item.spendPaise, item.paid))
    .filter((cost): cost is number => cost !== null);
  const bestCost = costs.length > 0 ? Math.min(...costs) : null;

  const judged = ads.map((item): JudgedAd => {
    const clientCostPaise = costEach(item.spendPaise, item.paid);
    let verdict: Verdict;
    if (item.spendPaise <= 0) verdict = 'unpaid';
    else if (clientCostPaise === null || bestCost === null) verdict = 'none';
    else if (spending.length === 1) verdict = 'alone';
    else if (clientCostPaise === bestCost) verdict = 'best';
    else if (clientCostPaise >= bestCost * dearer) verdict = 'poor';
    else verdict = 'fair';
    return {
      ...item,
      clientCostPaise,
      timesBack: timesBack(item.valuePaise, item.spendPaise),
      verdict,
    };
  });

  const rank = (item: JudgedAd) =>
    item.verdict === 'unpaid' ? 2 : item.clientCostPaise === null ? 1 : 0;
  return judged.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.clientCostPaise ?? 0) - (b.clientCostPaise ?? 0) ||
      b.spendPaise - a.spendPaise ||
      a.name.localeCompare(b.name),
  );
}

// ---- What to do ----

export interface Advice {
  key: 'move' | 'pause' | 'push';
  /** What to do, in one short sentence. */
  say: string;
  /** Why, in one sentence with the figures in it. */
  why: string;
  /** The sums behind it, one per line. */
  working: string[];
}

const whole = (count: number): string => count.toLocaleString('en-IN');

/** "1 paying client", "20 paying clients", "no chats". */
export function countOf(count: number, one: string, many = `${one}s`): string {
  if (count === 0) return `no ${many}`;
  return `${whole(count)} ${count === 1 ? one : many}`;
}

/** What to do about each source that costs nothing in ads, and how to name it in a sentence. */
const PUSH: Record<Exclude<Source, 'meta_ad'>, { say: string; subject: string }> = {
  referral: { say: 'Start a referral push.', subject: 'Referrals' },
  google: { say: 'Put more effort into Google.', subject: 'Google' },
  instagram: { say: 'Post more on Instagram.', subject: 'Instagram' },
  whatsapp: { say: 'Make the WhatsApp number easier to find.', subject: 'WhatsApp' },
  walk_in: { say: 'Make more of people walking in.', subject: 'Walk-ins' },
};

function moveBudget(ads: readonly JudgedAd[]): Advice | null {
  const best = ads.find((item) => item.verdict === 'best');
  const poor = ads
    .filter((item) => item.verdict === 'poor')
    .sort((a, b) => (b.clientCostPaise ?? 0) - (a.clientCostPaise ?? 0))[0];
  if (!best?.clientCostPaise || !poor?.clientCostPaise) return null;
  const could = Math.floor(poor.spendPaise / best.clientCostPaise);
  const sum = (item: JudgedAd) =>
    `"${item.name}": ${rupees(item.spendPaise)} spent ÷ ${countOf(item.paid, 'paying client')} = ${rupees(item.clientCostPaise ?? 0)} each.`;
  return {
    key: 'move',
    say: `Move budget from "${poor.name}" to "${best.name}".`,
    why: `A new client costs ${rupees(poor.clientCostPaise)} on the first and ${rupees(best.clientCostPaise)} on the second.`,
    working: [
      sum(poor),
      sum(best),
      `At ${rupees(best.clientCostPaise)} a client, the ${rupees(poor.spendPaise)} spent on "${poor.name}" pays for about ${countOf(could, 'client')}, not ${whole(poor.paid)}.`,
    ],
  };
}

function pauseAd(ads: readonly JudgedAd[]): Advice | null {
  const best = ads.find((item) => item.verdict === 'best');
  const bestCost = best?.clientCostPaise;
  if (!best || !bestCost) return null;
  // Only an ad that has already spent what a client costs elsewhere: less than that is too early.
  const idle = ads
    .filter((item) => item.verdict === 'none' && item.spendPaise >= bestCost)
    .sort((a, b) => b.spendPaise - a.spendPaise)[0];
  if (!idle) return null;
  const could = Math.floor(idle.spendPaise / bestCost);
  return {
    key: 'pause',
    say: `Pause "${idle.name}".`,
    why: `It spent ${rupees(idle.spendPaise)}, brought ${countOf(idle.chats, 'chat')} and nobody bought.`,
    working: [
      `"${idle.name}": ${rupees(idle.spendPaise)} spent, ${countOf(idle.chats, 'chat')}, no paying clients.`,
      `On "${best.name}" a client costs ${rupees(bestCost)}, so ${rupees(idle.spendPaise)} there pays for about ${countOf(could, 'client')}.`,
    ],
  };
}

function pushSource(sources: readonly SourceFigures[]): Advice | null {
  const ads = sources.find((item) => item.source === 'meta_ad');
  const adsRate = ads ? inHundred(ads.paid, ads.leads) : 0;
  const free = sources
    .filter((item) => item.source !== 'meta_ad' && item.paid > 0)
    // Worth saying only when it turns people into clients more often than the ads do.
    .filter((item) => !ads || ads.leads === 0 || inHundred(item.paid, item.leads) > adsRate)
    .sort((a, b) => b.paid - a.paid || b.valuePaise - a.valuePaise)[0];
  if (!free || free.source === 'meta_ad') return null;
  const words = PUSH[free.source];
  const working = [
    `${SOURCE_NAME[free.source]}: ${whole(free.paid)} of ${countOf(free.leads, 'person', 'people')} became paying clients, ${inHundred(free.paid, free.leads)} in every 100.`,
  ];
  if (ads && ads.leads > 0) {
    working.push(
      `${SOURCE_NAME.meta_ad}: ${whole(ads.paid)} of ${countOf(ads.leads, 'person', 'people')}, ${adsRate} in every 100.`,
    );
  }
  working.push('No ad spend is recorded against this source.');
  return {
    key: 'push',
    say: words.say,
    why: `${words.subject} brought ${countOf(free.paid, 'paying client')} and ${rupees(free.valuePaise)} of packages with no ad spend.`,
    working,
  };
}

/**
 * Up to three things worth doing, most useful first, each with the sums behind it:
 * move budget from the dearest poor-value ad to the best one, pause an ad that has spent what a
 * client costs elsewhere and sold nothing, and push the source that wins the most clients without
 * ad money. An empty list means the figures give no reason to change anything.
 */
export function whatToDo(ads: readonly JudgedAd[], sources: readonly SourceFigures[]): Advice[] {
  return [moveBudget(ads), pauseAd(ads), pushSource(sources)].filter(
    (advice): advice is Advice => advice !== null,
  );
}
