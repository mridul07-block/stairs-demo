/**
 * The maths behind the Team screen: how full, how each person is doing, how many hours the next
 * weeks need, and what to do about it. Plain file with no server code in it: the page runs it on
 * the server and the sliders run it in the browser, so they answer at once. Time is in minutes
 * throughout and is turned into hours only when it is written.
 */

/**
 * Rules of thumb. STAIRS may want to change any of them, so they belong in Settings; they are
 * gathered here, and passed into every function, until they are added there.
 */
export const CAPACITY_DEFAULTS = {
  /** A client "booked again" when another visit starts within this many days of a finished one. */
  bookAgainDays: 14,
  /** A note is on time when it is written within this many hours of the visit ending. */
  noteHours: 24,
  /** Notes are expected after visits for these kinds of service. */
  noteKinds: ['physio', 'strength'],
  /** With fewer visits than this, a percentage says more about luck than about the person. */
  fewVisits: 10,
  /** The same, for figures counted in clients. */
  fewClients: 5,
  /** With fewer people than this, a branch average would give one colleague's figures away. */
  fewPeople: 3,
  /** "Lately" is this many full weeks before the current one. */
  recentWeeks: 4,
  /** How many weeks ahead the forecast looks. */
  weeksAhead: 4,
  /** A branch is well under the target when it is this many points below it. */
  wellUnderPoints: 10,
  /** A gap smaller than this many minutes a week is not worth a suggestion. */
  smallestGapMin: 360,
} as const;

export interface CapacityRules {
  bookAgainDays: number;
  noteHours: number;
  noteKinds: readonly string[];
  fewVisits: number;
  fewClients: number;
  fewPeople: number;
  recentWeeks: number;
  weeksAhead: number;
  wellUnderPoints: number;
  smallestGapMin: number;
}

const grouped = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });

/** Minutes as whole hours. */
export function hoursOf(minutes: number): number {
  return Math.round(minutes / 60) + 0;
}

/** "1 hour", "39 hours", "1,204 hours". */
export function hoursText(minutes: number): string {
  const hours = hoursOf(minutes);
  return `${grouped.format(hours)} ${hours === 1 ? 'hour' : 'hours'}`;
}

/** `part` of `whole` as a whole per cent; 0 when there is no whole. */
export function fullPct(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

/** A fullness beside the target, in words: "9 points over the aim", "on the aim". */
export function aimWords(pct: number, targetPct: number): string {
  const gap = Math.round(pct - targetPct);
  if (gap === 0) return 'on the aim';
  return `${Math.abs(gap)} ${Math.abs(gap) === 1 ? 'point' : 'points'} ${gap > 0 ? 'over' : 'under'} the aim`;
}

/* ---- People ---- */

/** So many out of so many. Kept as two counts so that averages can be worked out fairly. */
export interface Rate {
  part: number;
  of: number;
}

/** One person's figures for a period, or a team's average. */
export interface PersonFigures {
  /** Minutes of finished visits. */
  workedMin: number;
  /** Different clients with a finished visit. */
  clients: number;
  /** Visits the client came to, out of those and the ones they missed without cancelling. */
  showUp: Rate;
  /** Clients with another visit soon after their latest finished one, out of clients seen. */
  bookAgain: Rate;
  /**
   * Pain scores: the first score minus the latest, added up over `clients` clients. More is
   * better. Null when the reader may not see health data.
   */
  painDrop: { total: number; clients: number } | null;
  /** Notes written in time, out of finished visits old enough to judge. */
  notesOnTime: Rate;
}

/** A rate as a whole per cent, or null when there are too few to judge. */
export function rateOf(rate: Rate, least: number): number | null {
  return rate.of >= least && rate.of > 0 ? Math.round((rate.part / rate.of) * 100) : null;
}

/** "94%", or "too few visits" when a percentage would mislead. */
export function rateText(rate: Rate, least: number, few = 'too few visits'): string {
  const value = rateOf(rate, least);
  return value === null ? few : `${value}%`;
}

/** The average fall in pain score per client, to one decimal place; null when too few. */
export function painChange(drop: PersonFigures['painDrop'], least: number): number | null {
  if (!drop || drop.clients < least || drop.clients === 0) return null;
  return Math.round((drop.total / drop.clients) * 10) / 10 + 0;
}

/** "3.9 lower", "0.4 higher", "no change", or null when too few. */
export function painText(drop: PersonFigures['painDrop'], least: number): string | null {
  const change = painChange(drop, least);
  if (change === null) return null;
  if (change === 0) return 'no change';
  return `${Math.abs(change).toFixed(1)} ${change > 0 ? 'lower' : 'higher'}`;
}

/**
 * The pain figure as it is written beside a person: the change, or why there is none to show.
 * Used by the Team screen and by "My figures", so both say the same thing.
 */
export function painWords(
  figures: Pick<PersonFigures, 'painDrop'>,
  rules: Pick<CapacityRules, 'fewClients'>,
): string {
  return (
    painText(figures.painDrop, rules.fewClients) ??
    ((figures.painDrop?.clients ?? 0) === 0 ? 'not recorded' : 'too few visits')
  );
}

/** Notes on time as it is written beside a person. Some people's visits need no note at all. */
export function notesWords(
  figures: Pick<PersonFigures, 'notesOnTime' | 'workedMin'>,
  rules: Pick<CapacityRules, 'fewVisits'>,
): string {
  return figures.notesOnTime.of === 0 && figures.workedMin > 0
    ? 'none expected'
    : rateText(figures.notesOnTime, rules.fewVisits);
}

function addRates(rates: Rate[]): Rate {
  return rates.reduce((sum, rate) => ({ part: sum.part + rate.part, of: sum.of + rate.of }), {
    part: 0,
    of: 0,
  });
}

/**
 * The team's average. Hours and clients are the plain average per person. The rates are worked
 * out over everybody's visits together, so one person with three visits cannot swing them.
 */
export function averageFigures(people: readonly PersonFigures[]): PersonFigures {
  const count = people.length;
  const mean = (pick: (person: PersonFigures) => number) =>
    count === 0 ? 0 : Math.round(people.reduce((sum, person) => sum + pick(person), 0) / count);
  const scored = people.flatMap((person) => (person.painDrop ? [person.painDrop] : []));
  return {
    workedMin: mean((person) => person.workedMin),
    clients: mean((person) => person.clients),
    showUp: addRates(people.map((person) => person.showUp)),
    bookAgain: addRates(people.map((person) => person.bookAgain)),
    painDrop:
      scored.length === 0
        ? null
        : {
            total: scored.reduce((sum, drop) => sum + drop.total, 0),
            clients: scored.reduce((sum, drop) => sum + drop.clients, 0),
          },
    notesOnTime: addRates(people.map((person) => person.notesOnTime)),
  };
}

/* ---- The weeks ahead ---- */

export interface ForecastWeek {
  /** The Monday the week starts on, as a day in India. */
  monday: string;
  /** Rostered minutes, less leave. */
  availableMin: number;
  /** Minutes of visits already in the calendar. */
  bookedMin: number;
}

/** Everything the forecast needs to know about one branch. The server sends it; nothing else. */
export interface ForecastBranch {
  branchId: string;
  name: string;
  /** People rostered for this kind of service. */
  people: number;
  /** The weeks ahead, soonest first. */
  weeks: ForecastWeek[];
  /** Minutes booked in a usual week lately. */
  usualMin: number;
  /** New leads a week lately. */
  leadsPerWeek: number;
  /** The share of those leads who booked a first visit, 0 to 1. */
  bookShare: number;
  /** Minutes a week a new client takes in their first weeks. */
  newClientMinPerWeek: number;
}

/** The two sliders. */
export interface Dials {
  /** How full a branch should be, in per cent. */
  targetPct: number;
  /** New leads against the recent average: 20 is a fifth more, -10 a tenth fewer. */
  leadsChangePct: number;
}

/** How far the two sliders on the Team screen go. */
export const DIAL_RANGE = {
  targetLow: 50,
  targetHigh: 100,
  leadsLow: -50,
  leadsHigh: 100,
} as const;

/**
 * Where the forecast stands before anyone moves a slider: the target from Settings, kept inside
 * what the slider can show, and as many leads as lately. Home's suggestion uses the same start,
 * so it reads the same as the Team screen does when it opens.
 */
export function startDials(targetPct: number): Dials {
  return {
    targetPct: Math.min(Math.max(targetPct, DIAL_RANGE.targetLow), DIAL_RANGE.targetHigh),
    leadsChangePct: 0,
  };
}

export interface WeekNeed extends ForecastWeek {
  /** Minutes still expected to be booked, for the week to reach its usual level. */
  fillMin: number;
  /** Minutes from leads above (or below) the usual number. Can be negative. */
  leadsMin: number;
  neededMin: number;
}

/**
 * Hours needed in one week ahead: what is already booked, plus what usually still gets booked
 * (the week filling up to the recent weekly average), plus the extra clients that more leads
 * would bring. `index` is 0 for the first week ahead: a client won in week one is still coming
 * in week four, so the extra grows week by week. Never less than what is already booked.
 */
export function weekNeed(branch: ForecastBranch, index: number, dials: Dials): WeekNeed {
  const week = branch.weeks[index] ?? { monday: '', availableMin: 0, bookedMin: 0 };
  const fillMin = Math.max(0, branch.usualMin - week.bookedMin);
  const extraLeads = (branch.leadsPerWeek * dials.leadsChangePct) / 100;
  const leadsMin =
    Math.round(extraLeads * branch.bookShare * branch.newClientMinPerWeek * (index + 1)) + 0;
  return {
    ...week,
    fillMin,
    leadsMin,
    neededMin: Math.max(week.bookedMin, Math.round(week.bookedMin + fillMin + leadsMin)),
  };
}

/** `staff needed = hours needed ÷ (hours per person × target fullness)`. */
export function staffNeeded(neededMin: number, minPerPerson: number, targetPct: number): number {
  const carried = minPerPerson * (targetPct / 100);
  return carried > 0 ? neededMin / carried : 0;
}

export interface BranchNeed {
  branchId: string;
  name: string;
  weeks: WeekNeed[];
  /** The average over the weeks ahead, in minutes a week. */
  neededMin: number;
  availableMin: number;
  people: number;
  /** Rostered minutes a week for one person. */
  minPerPerson: number;
  staffNeeded: number;
  /** How full the branch would be: needed out of available. */
  fullPct: number;
}

/** One branch over all the weeks ahead. */
export function branchNeed(branch: ForecastBranch, dials: Dials): BranchNeed {
  const weeks = branch.weeks.map((_, index) => weekNeed(branch, index, dials));
  const average = (pick: (week: WeekNeed) => number) =>
    weeks.length === 0
      ? 0
      : Math.round(weeks.reduce((sum, week) => sum + pick(week), 0) / weeks.length);
  const neededMin = average((week) => week.neededMin);
  const availableMin = average((week) => week.availableMin);
  const minPerPerson = branch.people > 0 ? availableMin / branch.people : 0;
  return {
    branchId: branch.branchId,
    name: branch.name,
    weeks,
    neededMin,
    availableMin,
    people: branch.people,
    minPerPerson,
    staffNeeded: staffNeeded(neededMin, minPerPerson, dials.targetPct),
    fullPct: fullPct(neededMin, availableMin),
  };
}

/* ---- What to do ---- */

/** What the suggestion needs to know about a branch. `BranchNeed` fits. */
export interface BranchLoad {
  name: string;
  neededMin: number;
  availableMin: number;
  minPerPerson: number;
}

export interface Suggestion {
  kind: 'move' | 'ads' | 'hire' | 'none';
  /** What to do, in one sentence. */
  say: string;
  /** Why, in one sentence. */
  why: string;
  /** The sums behind it, one line each. */
  working: string[];
}

const people = (count: number): string => `${count} more ${count === 1 ? 'person' : 'people'}`;

/**
 * One thing to do, picked in this order: move hours from a branch well under the target to one
 * over it; otherwise run ads where it is empty; otherwise hire. A branch at the target needs
 * exactly `needed ÷ target` hours on the roster: more than it has is "short", less is "to spare".
 */
export function suggest(
  branches: readonly BranchLoad[],
  targetPct: number,
  rules: Pick<CapacityRules, 'wellUnderPoints' | 'smallestGapMin'> = CAPACITY_DEFAULTS,
): Suggestion {
  const target = Math.max(1, targetPct);
  const loads = branches
    .filter((branch) => branch.availableMin > 0)
    .map((branch) => {
      const atTargetMin = branch.neededMin / (target / 100);
      return {
        ...branch,
        pct: fullPct(branch.neededMin, branch.availableMin),
        atTargetMin,
        shortMin: atTargetMin - branch.availableMin,
        spareMin: branch.availableMin - atTargetMin,
        /** Bookings that would bring it up to the target. */
        roomMin: branch.availableMin * (target / 100) - branch.neededMin,
      };
    });
  const byName = (a: BranchLoad, b: BranchLoad) => a.name.localeCompare(b.name);
  const short = loads
    .filter((branch) => branch.shortMin >= rules.smallestGapMin)
    .sort((a, b) => b.shortMin - a.shortMin || byName(a, b));
  const spare = loads
    .filter(
      (branch) =>
        branch.pct <= target - rules.wellUnderPoints && branch.spareMin >= rules.smallestGapMin,
    )
    .sort((a, b) => b.spareMin - a.spareMin || byName(a, b));

  const working = loads.map((branch) => {
    const gap =
      branch.shortMin >= 0.5 * 60
        ? `${hoursText(branch.shortMin)} short`
        : branch.spareMin >= 0.5 * 60
          ? `${hoursText(branch.spareMin)} to spare`
          : 'exactly right';
    return `${branch.name}: needs ${hoursText(branch.neededMin)} a week and has ${hoursText(branch.availableMin)}, so it would be ${branch.pct}% full. To be ${target}% full it should have ${hoursText(branch.atTargetMin)}: ${gap}.`;
  });

  const to = short[0];
  const from = spare[0];
  const alone = loads.length === 1;

  if (to && from) {
    const moveMin = Math.min(to.shortMin, from.spareMin);
    const leftMin = to.shortMin - moveMin;
    const each = from.minPerPerson > 0 ? (moveMin / from.minPerPerson).toFixed(1) : null;
    return {
      kind: 'move',
      say: `Move about ${hoursText(moveMin)} a week from ${from.name} to ${to.name}.`,
      why:
        `${to.name} is ${hoursText(to.shortMin)} a week short of the ${target}% aim, and ${from.name} has ${hoursText(from.spareMin)} a week to spare` +
        (leftMin >= rules.smallestGapMin
          ? `, so ${to.name} would still be ${hoursText(leftMin)} short.`
          : '.'),
      working: [
        ...working,
        `${to.name} is the most short and ${from.name} has the most to spare. The move is the smaller of the two: ${hoursText(moveMin)}.${each ? ` That is ${each} of a person's week at ${from.name} (${hoursText(from.minPerPerson)} each).` : ''}`,
      ],
    };
  }
  // Ads go to the emptiest branch, which is not always the one with the most hours to spare.
  const empty = [...spare].sort((a, b) => a.pct - b.pct || byName(a, b))[0];
  if (empty) {
    const room = hoursOf(empty.roomMin);
    return {
      kind: 'ads',
      say: `Run ads for ${empty.name}.`,
      why: `It is heading for ${empty.pct}% full, and about ${grouped.format(room)} more booked ${room === 1 ? 'hour' : 'hours'} a week would bring it to ${target}%.`,
      working: alone
        ? working
        : [
            ...working,
            `No branch is short, so there is nowhere to move hours to. ${empty.name} is the emptiest.`,
          ],
    };
  }
  if (to) {
    const hires = to.minPerPerson > 0 ? Math.max(1, Math.round(to.shortMin / to.minPerPerson)) : 1;
    return {
      kind: 'hire',
      say: `Hire ${people(hires)} for ${to.name}.`,
      why: alone
        ? `It is ${hoursText(to.shortMin)} a week short of the ${target}% aim.`
        : `It is ${hoursText(to.shortMin)} a week short of the ${target}% aim, and no branch here has hours to spare.`,
      working: [
        ...working,
        `${hoursText(to.shortMin)} short ÷ ${hoursText(to.minPerPerson)} a week for one person = ${(to.minPerPerson > 0 ? to.shortMin / to.minPerPerson : 0).toFixed(1)}, so ${people(hires)}.`,
      ],
    };
  }
  return {
    kind: 'none',
    say: 'Nothing needs to change.',
    why:
      loads.length === 0
        ? 'There are no rostered hours to judge.'
        : alone
          ? `${loads[0]?.name ?? 'The branch'} is close to the ${target}% aim.`
          : `Every branch here is close to the ${target}% aim.`,
    working,
  };
}
