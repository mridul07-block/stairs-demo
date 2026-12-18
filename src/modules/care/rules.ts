import { z } from 'zod';
import { istDay } from '@/lib/ist';

/**
 * The rules of the care part, with no database in them: the short form's questions and how its
 * answers are kept, the warning signs, the pain line, and "Same as last time". A plain file: the
 * server reads it, and its lists are handed to browser code as values.
 *
 * All wording here is our own, kept general and short. None of it is advice to a client.
 */

/** A part of the body a client can mark. `key` is what is stored. */
export interface BodyArea {
  key: string;
  label: string;
}

export const BODY_AREAS = [
  { key: 'head', label: 'Head or jaw' },
  { key: 'neck', label: 'Neck' },
  { key: 'left_shoulder', label: 'Left shoulder' },
  { key: 'right_shoulder', label: 'Right shoulder' },
  { key: 'upper_back', label: 'Upper back' },
  { key: 'lower_back', label: 'Lower back' },
  { key: 'left_elbow', label: 'Left elbow' },
  { key: 'right_elbow', label: 'Right elbow' },
  { key: 'left_wrist', label: 'Left wrist or hand' },
  { key: 'right_wrist', label: 'Right wrist or hand' },
  { key: 'left_hip', label: 'Left hip' },
  { key: 'right_hip', label: 'Right hip' },
  { key: 'left_knee', label: 'Left knee' },
  { key: 'right_knee', label: 'Right knee' },
  { key: 'left_ankle', label: 'Left ankle or foot' },
  { key: 'right_ankle', label: 'Right ankle or foot' },
] as const satisfies readonly BodyArea[];

type AreaKey = (typeof BODY_AREAS)[number]['key'];
const AREA_KEYS = BODY_AREAS.map((area) => area.key) as [AreaKey, ...AreaKey[]];

/** The words for an area. An area this list does not know is shown as it was stored. */
export function areaLabel(key: string): string {
  const known = BODY_AREAS.find((area) => area.key === key);
  if (known) return known.label;
  const words = key.replaceAll('_', ' ').trim();
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/** For example "Left knee and lower back". */
export function areasText(keys: readonly string[]): string {
  const labels = keys.map((key, index) =>
    index === 0 ? areaLabel(key) : lowerFirst(areaLabel(key)),
  );
  if (labels.length <= 1) return labels[0] ?? 'No area marked';
  return `${labels.slice(0, -1).join(', ')} and ${labels.at(-1) ?? ''}`;
}

/**
 * Yes or no questions whose "yes" the physio must see before anything else. `word` is the short
 * label stored and shown to staff; `ask` is what the client reads.
 */
export const WARNING_SIGNS = [
  {
    key: 'numbness',
    word: 'Numbness or tingling',
    ask: 'Do you have numbness, tingling or weakness in an arm or a leg?',
  },
  {
    key: 'night',
    word: 'Pain at night or at rest',
    ask: 'Does the pain wake you at night, or stay even when you rest?',
  },
  {
    key: 'bladder',
    word: 'Bladder or bowel change',
    ask: 'Have you had new trouble controlling your bladder or bowels?',
  },
  {
    key: 'weight',
    word: 'Weight loss without trying',
    ask: 'Have you lost weight lately without trying to?',
  },
  {
    key: 'fall',
    word: 'After a fall or accident',
    ask: 'Did this start after a fall, a crash or a hard knock?',
  },
  {
    key: 'fever',
    word: 'Fever or feeling unwell',
    ask: 'Have you had a fever, or felt unwell, along with the pain?',
  },
] as const;

export type WarningKey = (typeof WARNING_SIGNS)[number]['key'];

/** The short labels of every sign answered "yes", in the order they are asked. */
export function flaggedSigns(answers: Partial<Record<WarningKey, boolean>>): string[] {
  return WARNING_SIGNS.filter((sign) => answers[sign.key] === true).map((sign) => sign.word);
}

export const SINCE_CHOICES = [
  'A few days',
  '1 to 2 weeks',
  '3 to 6 weeks',
  '2 to 6 months',
  'More than 6 months',
] as const;

export const WORSE_CHOICES = [
  'Sitting for long',
  'Standing for long',
  'Walking',
  'Running',
  'Stairs',
  'Lifting',
  'Bending',
  'Lying down',
  'Sport or exercise',
] as const;

/** What a client reads when their link is wrong, expired or used up. It never says which. */
export const LINK_ENDED = 'This link has ended. Please ask the front desk for a new one.';

/** The consent line the client ticks. Short and honest about who reads the answers. */
export const CONSENT_LINE =
  'I agree that STAIRS may keep these answers and that the physios and coaches who look after me may read them, to plan my care.';

/** What the short form sends. Checked again on the server, whatever the browser did. */
export const intakeFormSchema = z.object({
  areas: z.array(z.enum(AREA_KEYS)).min(1).max(AREA_KEYS.length),
  since: z.enum(SINCE_CHOICES),
  pain: z.number().int().min(0).max(10),
  worse: z.array(z.enum(WORSE_CHOICES)).max(WORSE_CHOICES.length),
  worseOther: z.string().trim().max(120),
  history: z.string().trim().max(600),
  signs: z.object({
    numbness: z.boolean(),
    night: z.boolean(),
    bladder: z.boolean(),
    weight: z.boolean(),
    fall: z.boolean(),
    fever: z.boolean(),
  }),
  goal: z.string().trim().min(1).max(200),
  consent: z.literal(true),
});

export type IntakeForm = z.infer<typeof intakeFormSchema>;

/** The form as the browser holds it, before the server has checked it. */
export interface IntakeDraft {
  areas: string[];
  since: string;
  pain: number;
  worse: string[];
  worseOther: string;
  history: string;
  signs: Record<string, boolean>;
  goal: string;
  consent: boolean;
}

/** The answers as kept in `intake.answers`. */
export interface IntakeAnswers {
  areas: string[];
  since: string;
  worse: string;
  history: string;
  goal: string;
}

/** Turns a checked form into what one `intake` row holds. */
export function intakeRow(form: IntakeForm): {
  answers: IntakeAnswers;
  pain: number;
  warningSigns: string[];
} {
  const worse = [...new Set<string>(form.worse), form.worseOther].filter(Boolean).join(', ');
  return {
    answers: {
      areas: BODY_AREAS.map((area) => area.key).filter((key) => form.areas.includes(key)),
      since: form.since,
      worse: worse || 'Nothing in particular',
      history: form.history || 'Nothing to report',
      goal: form.goal,
    },
    pain: form.pain,
    warningSigns: flaggedSigns(form.signs),
  };
}

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

/** Reads stored answers without trusting their shape: anything missing comes back empty. */
export function readAnswers(raw: unknown): IntakeAnswers {
  const from = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const areas = Array.isArray(from.areas) ? from.areas : [];
  return {
    areas: areas.filter((item): item is string => typeof item === 'string'),
    since: text(from.since),
    worse: text(from.worse),
    history: text(from.history),
    goal: text(from.goal),
  };
}

function lowerFirst(words: string): string {
  return words.charAt(0).toLowerCase() + words.slice(1);
}

/**
 * The form in two short lines for the physio's day: where and how much, then how long and what
 * makes it worse. For example ["Left knee, pain 7 out of 10", "For 3 weeks, worse with running"].
 */
export function formSummary(form: {
  answers: IntakeAnswers;
  pain: number | null;
}): [string, string] {
  const where = areasText(form.answers.areas);
  const first = form.pain === null ? where : `${where}, pain ${form.pain} out of 10`;
  const since = form.answers.since ? `For ${lowerFirst(form.answers.since)}` : '';
  const worse = form.answers.worse ? `worse with ${lowerFirst(form.answers.worse)}` : '';
  const second = since && worse ? `${since}, ${worse}` : since || worse.replace(/^w/, 'W');
  return [first, second];
}

/** One dot on the pain line: a visit that has a note with a pain score. */
export interface PainPoint {
  /** The day of the visit in India. */
  day: string;
  pain: number;
}

/** Pain scores in visit order, oldest first. Visits without a score are left out. */
export function painLine(notes: readonly { at: Date; pain: number | null }[]): PainPoint[] {
  return notes
    .filter((note): note is { at: Date; pain: number } => note.pain !== null)
    .toSorted((a, b) => a.at.getTime() - b.at.getTime())
    .map((note) => ({ day: istDay(note.at), pain: note.pain }));
}

/** First score, latest score, and the difference (negative means less pain). Null under two. */
export function painChange(
  points: readonly PainPoint[],
): { first: number; last: number; change: number } | null {
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last || points.length < 2) return null;
  return { first: first.pain, last: last.pain, change: last.pain - first.pain };
}

/** The pain line as one plain sentence of fact. */
export function painSentence(points: readonly PainPoint[]): string {
  const only = points[0];
  if (!only) return 'No pain score has been written down yet.';
  const change = painChange(points);
  if (!change) return `Pain was ${only.pain} out of 10 at the one visit with a score.`;
  if (change.change === 0) {
    return `Pain is ${change.last} out of 10, the same as at the first of ${points.length} visits.`;
  }
  return `Pain went from ${change.first} to ${change.last} out of 10 over ${points.length} visits.`;
}

/** What a session note holds besides the pain score. First visits and later visits differ. */
export interface NoteBody {
  movement?: string;
  strength?: string;
  finding?: string;
  plan?: string;
  /** The package suggested at the first visit, by name as it was then, and its id. */
  suggestedPackage?: string;
  suggestedPackageId?: string;
  done?: string;
  next?: string;
}

const NOTE_FIELDS = [
  'movement',
  'strength',
  'finding',
  'plan',
  'suggestedPackage',
  'suggestedPackageId',
  'done',
  'next',
] as const;

/** Reads a stored note body without trusting its shape. Empty fields are left out. */
export function readNoteBody(raw: unknown): NoteBody {
  const from = (typeof raw === 'object' && raw !== null ? raw : {}) as Record<string, unknown>;
  const body: NoteBody = {};
  for (const field of NOTE_FIELDS) {
    const value = text(from[field]).trim();
    if (value) body[field] = value;
  }
  return body;
}

/** What "Same as last time" puts into a later visit's note. */
export interface LaterFill {
  pain: number | null;
  done: string;
  next: string;
}

/**
 * Fills a later visit's note from the one before it. After a first visit there is no "what was
 * done" to repeat, so only the pain score and the plan (as the next step) carry over. Null when
 * there is nothing to copy.
 */
export function sameAsLast(
  previous: { pain: number | null; body: unknown } | null,
): LaterFill | null {
  if (!previous) return null;
  const body = readNoteBody(previous.body);
  const fill = { pain: previous.pain, done: body.done ?? '', next: body.next ?? body.plan ?? '' };
  return fill.pain === null && !fill.done && !fill.next ? null : fill;
}

const line = (max = 600) => z.string().trim().max(max);

/** What the note form sends. */
export const noteInputSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('first'),
    appointmentId: z.uuid(),
    pain: z.number().int().min(0).max(10).nullable(),
    movement: line(),
    strength: line(),
    finding: line().min(1),
    plan: line().min(1),
    packageTypeId: z.uuid().nullable(),
    exercises: z
      .array(z.object({ exerciseId: z.uuid(), dose: line(80).min(1) }))
      .max(12)
      .refine((list) => new Set(list.map((item) => item.exerciseId)).size === list.length),
  }),
  z.object({
    kind: z.literal('later'),
    appointmentId: z.uuid(),
    pain: z.number().int().min(0).max(10).nullable(),
    done: line().min(1),
    next: line(),
  }),
]);

export type NoteInput = z.infer<typeof noteInputSchema>;

/** The note is written by the person who gave the session. The owner may write any. */
export function writesThisNote(person: { role: string; staffId: string }, visitStaffId: string) {
  return person.role === 'owner' || person.staffId === visitStaffId;
}

/** A note belongs to a visit that happened: not cancelled, not missed, not on a later day. */
export function visitTakesNote(visit: { status: string; startsAt: Date }, now: Date): boolean {
  if (visit.status === 'cancelled' || visit.status === 'no_show') return false;
  return visit.status !== 'booked' || istDay(visit.startsAt) <= istDay(now);
}

/** "Arjun" from "Arjun Mehta": all a client's own page ever shows of their name. */
export function firstName(fullName: string): string {
  return fullName.trim().split(/\s+/)[0] ?? '';
}

/** Sessions a client can still book, across the packages they can use today. */
export function sessionsLeft(
  wallet: readonly { lines: readonly { bookable: boolean; left: number; total: number }[] }[],
): { left: number; total: number } | null {
  const lines = wallet.flatMap((pack) => pack.lines).filter((item) => item.bookable);
  if (lines.length === 0) return null;
  return {
    left: lines.reduce((sum, item) => sum + Math.max(0, item.left), 0),
    total: lines.reduce((sum, item) => sum + item.total, 0),
  };
}
