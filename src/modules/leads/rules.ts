/**
 * The rules of the Leads board, and the words it uses. Plain file with no database in it: the
 * server and the browser both read it, and every rule here has a test beside it.
 */
import type { LEAD_SOURCES, LEAD_STAGES } from '@/db/schema';
import { addDays, atIst, istDay } from '@/lib/ist';

export type LeadStage = (typeof LEAD_STAGES)[number];
export type LeadSource = (typeof LEAD_SOURCES)[number];

/** The columns of the board, left to right. */
export const STAGES = [
  'new',
  'qualified',
  'booked',
  'came_in',
  'bought',
  'lost',
] as const satisfies readonly LeadStage[];

export const STAGE_LABEL: Record<LeadStage, string> = {
  new: 'New',
  qualified: 'Qualified',
  booked: 'Booked',
  came_in: 'Came in',
  bought: 'Bought',
  lost: 'Lost',
};

/** What each column means, for the line under its name on a phone and for screen readers. */
export const STAGE_MEANS: Record<LeadStage, string> = {
  new: 'Wrote to us, questions not answered yet',
  qualified: 'Told us what they want',
  booked: 'Has a first visit booked',
  came_in: 'Came for a first visit',
  bought: 'Bought a package',
  lost: 'Did not go ahead',
};

export const SOURCE_LABEL: Record<LeadSource, string> = {
  meta_ad: 'Meta ad',
  google: 'Google',
  instagram: 'Instagram',
  whatsapp: 'WhatsApp',
  referral: 'Friend or doctor',
  walk_in: 'Walked in',
};

export function stageOf(value: string | undefined): LeadStage | null {
  return STAGES.find((stage) => stage === value) ?? null;
}

/** The periods the board can show, in days. The first is the one shown when none is chosen. */
export const PERIODS = [14, 30, 90] as const;
export type Period = (typeof PERIODS)[number];

export function periodOf(value: string | undefined): Period {
  return PERIODS.find((days) => String(days) === value) ?? PERIODS[0];
}

/** The first moment of a period: it covers today in India and the days before it. */
export function periodStart(days: number, now: Date): Date {
  return atIst(addDays(istDay(now), -(days - 1)));
}

/** Cards shown in a column before "and N more", and after it has been pressed. */
export const COLUMN_CAP = 6;
export const COLUMN_CAP_MORE = 60;

// ---- Moving a lead ----

/** The stages a lead passes through on its way to buying, in order. "Lost" stands apart. */
const PATH: readonly LeadStage[] = ['new', 'qualified', 'booked', 'came_in', 'bought'];

/**
 * Why a person may not move a lead from one stage to another by hand, in words for them, or null
 * when they may. By hand a lead only moves forward. "Bought" is never set by hand: selling a
 * package sets it. "Lost" has its own path, because it needs a reason.
 */
export function moveProblem(from: LeadStage, to: LeadStage): string | null {
  if (to === 'lost') return 'Use "Mark as lost" and give the reason.';
  if (to === 'bought') return 'A lead becomes "Bought" when a package is sold to them.';
  if (from === 'lost') return 'This lead is marked lost. Reopen it first.';
  if (from === 'bought') return 'This person has already bought a package.';
  if (PATH.indexOf(to) <= PATH.indexOf(from)) return 'A lead can only move forward.';
  return null;
}

/** The one next stage a person can move a lead to by hand, or null when there is none. */
export function nextByHand(from: LeadStage): LeadStage | null {
  const next = PATH[PATH.indexOf(from) + 1];
  return from !== 'lost' && next && moveProblem(from, next) === null ? next : null;
}

/** A lead can be marked lost at any point before it has bought. */
export function canLose(from: LeadStage): boolean {
  return from !== 'bought' && from !== 'lost';
}

export const LOST_REASON_MAX = 120;

/** Reasons offered as one-tap choices. Anything else can be typed. */
export const LOST_REASONS = [
  'Stopped replying',
  'Price',
  'Too far from a branch',
  'Chose another clinic',
] as const;

/** The reason as it is kept, or null when what was typed is not a reason. */
export function lostReasonOf(typed: string): string | null {
  const reason = typed.trim().replace(/\s+/g, ' ');
  return reason.length >= 2 && reason.length <= LOST_REASON_MAX ? reason : null;
}

/** The four things we ask a new person. */
export interface Answers {
  wants: string | null;
  branchId: string | null;
  howSoon: string | null;
  beenBefore: boolean | null;
}

export function answeredAll(answers: Answers): boolean {
  return (
    answers.wants !== null &&
    answers.branchId !== null &&
    answers.howSoon !== null &&
    answers.beenBefore !== null
  );
}

/**
 * Where a lost lead goes when it is reopened. We do not keep the stage it was lost from, so it
 * goes back to "Qualified" when all four questions were answered and to "New" otherwise; a
 * booking, a first visit or a sale then moves it on as usual.
 */
export function reopenedStage(answers: Answers): 'new' | 'qualified' {
  return answeredAll(answers) ? 'qualified' : 'new';
}

// ---- Who is answering a chat ----

export type ChatState = 'bot' | 'staff' | 'closed';

/**
 * A person can take a chat over from the assistant, from a colleague, or pick up one that asked
 * for a person and has nobody yet. The only chat they cannot take is the one they already hold.
 */
export function canTakeOver(
  chat: { state: ChatState; assignedStaffId: string | null },
  staffId: string | null,
): boolean {
  return (
    chat.state !== 'staff' || chat.assignedStaffId === null || chat.assignedStaffId !== staffId
  );
}

/** Only a chat a person holds can be handed back to the assistant. */
export function canHandBack(state: ChatState): boolean {
  return state === 'staff';
}

// ---- Figures ----

export interface SourceCount {
  source: LeadSource;
  count: number;
}

export interface NamedCount {
  name: string;
  value: number;
}

/**
 * Sources for a ring, biggest first. A ring reads well with up to five parts, so with more than
 * five sources the four biggest are kept and the rest are added up as "Other". Sources with no
 * leads are left out.
 */
export function foldSources(rows: SourceCount[], max = 5): NamedCount[] {
  const sorted = rows
    .filter((row) => row.count > 0)
    .sort((a, b) => b.count - a.count || a.source.localeCompare(b.source))
    .map((row) => ({ name: SOURCE_LABEL[row.source], value: row.count }));
  if (sorted.length <= max) return sorted;
  const kept = sorted.slice(0, max - 1);
  const rest = sorted.slice(max - 1).reduce((sum, row) => sum + row.value, 0);
  return [...kept, { name: 'Other', value: rest }];
}

/** How fast the first reply came, as the chart's four columns name it. */
export const REPLY_LABEL = {
  within5: 'In 5 minutes',
  withinHour: 'In 1 hour',
  sameDay: 'Same day',
  later: 'Later',
} as const;

export type ReplyBucket = keyof typeof REPLY_LABEL;
export const REPLY_BUCKETS = [
  'within5',
  'withinHour',
  'sameDay',
  'later',
] as const satisfies readonly ReplyBucket[];

/** A whole percentage of a total; 0 when there is nothing to share out. */
export function percent(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0;
}

/** Whole minutes between two moments, never negative. */
export function minutesBetween(from: Date, to: Date): number {
  return Math.max(0, Math.floor((to.getTime() - from.getTime()) / 60_000));
}

/** A length of time in a few words: "just now", "12 min", "3 hrs", "2 days". */
export function span(minutes: number): string {
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? '1 hr' : `${hours} hrs`;
  const days = Math.floor(hours / 24);
  return days === 1 ? '1 day' : `${days} days`;
}

/** How long ago something happened: "just now", "12 min ago". */
export function ago(since: Date, now: Date): string {
  const words = span(minutesBetween(since, now));
  return words === 'just now' ? words : `${words} ago`;
}
