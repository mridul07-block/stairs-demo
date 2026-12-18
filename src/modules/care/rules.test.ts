import { describe, expect, it } from 'vitest';
import {
  areaLabel,
  areasText,
  BODY_AREAS,
  firstName,
  flaggedSigns,
  formSummary,
  intakeFormSchema,
  intakeRow,
  noteInputSchema,
  painChange,
  painLine,
  painSentence,
  readAnswers,
  readNoteBody,
  sameAsLast,
  sessionsLeft,
  visitTakesNote,
  WARNING_SIGNS,
  writesThisNote,
  type IntakeForm,
} from './rules';

const NO_SIGNS = {
  numbness: false,
  night: false,
  bladder: false,
  weight: false,
  fall: false,
  fever: false,
};

const form = (changes: Partial<IntakeForm> = {}): IntakeForm => ({
  areas: ['left_knee'],
  since: '3 to 6 weeks',
  pain: 6,
  worse: ['Running', 'Stairs'],
  worseOther: '',
  history: '',
  signs: NO_SIGNS,
  goal: 'Run 5 km again',
  consent: true,
  ...changes,
});

describe('body areas', () => {
  it('has about 16 areas, each with its own key and words', () => {
    expect(BODY_AREAS).toHaveLength(16);
    expect(new Set(BODY_AREAS.map((area) => area.key)).size).toBe(16);
    expect(new Set(BODY_AREAS.map((area) => area.label)).size).toBe(16);
  });

  it('knows every area the sample data uses', () => {
    for (const key of [
      'left_knee',
      'right_knee',
      'lower_back',
      'right_shoulder',
      'neck',
      'left_ankle',
    ]) {
      expect(BODY_AREAS.some((area) => area.key === key)).toBe(true);
    }
  });

  it('puts areas into words, and shows an unknown one as it was stored', () => {
    expect(areaLabel('lower_back')).toBe('Lower back');
    expect(areaLabel('left_big_toe')).toBe('Left big toe');
    expect(areasText([])).toBe('No area marked');
    expect(areasText(['left_knee'])).toBe('Left knee');
    expect(areasText(['left_knee', 'lower_back'])).toBe('Left knee and lower back');
    expect(areasText(['neck', 'left_knee', 'lower_back'])).toBe('Neck, left knee and lower back');
  });
});

describe('warning signs', () => {
  it('flags nothing when every answer is no', () => {
    expect(flaggedSigns(NO_SIGNS)).toEqual([]);
  });

  it('flags each yes by its short label, in the order asked', () => {
    expect(flaggedSigns({ ...NO_SIGNS, fever: true, numbness: true })).toEqual([
      'Numbness or tingling',
      'Fever or feeling unwell',
    ]);
  });

  it('keeps the label the sample data already uses', () => {
    expect(WARNING_SIGNS.map((sign) => sign.word)).toContain('Numbness or tingling');
  });

  it('asks questions, and never tells the client what an answer means', () => {
    for (const sign of WARNING_SIGNS) {
      expect(sign.ask.endsWith('?')).toBe(true);
      expect(sign.ask).not.toMatch(/should|must|urgent|doctor|emergency/i);
    }
  });
});

describe('the short form', () => {
  it('accepts a complete form', () => {
    expect(intakeFormSchema.safeParse(form()).success).toBe(true);
  });

  it('refuses a form without consent, an area, a goal, or with pain outside 0 to 10', () => {
    const bad: unknown[] = [
      { ...form(), consent: false },
      form({ areas: [] }),
      form({ goal: '   ' }),
      form({ pain: 11 }),
      form({ pain: -1 }),
      form({ pain: 2.5 }),
      { ...form(), areas: ['left_wing'] },
      { ...form(), since: 'Ages' },
      { ...form(), signs: { ...NO_SIGNS, fever: undefined } },
    ];
    for (const item of bad) expect(intakeFormSchema.safeParse(item).success).toBe(false);
  });

  it('turns the form into one row: answers, pain, and the signs answered yes', () => {
    const row = intakeRow(
      form({
        areas: ['lower_back', 'left_knee', 'left_knee'],
        worseOther: 'Driving',
        signs: { ...NO_SIGNS, night: true },
      }),
    );
    expect(row).toEqual({
      answers: {
        areas: ['lower_back', 'left_knee'],
        since: '3 to 6 weeks',
        worse: 'Running, Stairs, Driving',
        history: 'Nothing to report',
        goal: 'Run 5 km again',
      },
      pain: 6,
      warningSigns: ['Pain at night or at rest'],
    });
  });

  it('says so when nothing makes it worse', () => {
    expect(intakeRow(form({ worse: [] })).answers.worse).toBe('Nothing in particular');
  });

  it('reads stored answers of any shape without failing', () => {
    expect(readAnswers(null)).toEqual({ areas: [], since: '', worse: '', history: '', goal: '' });
    expect(readAnswers({ areas: ['neck', 4], since: '1 week', goal: 7 })).toEqual({
      areas: ['neck'],
      since: '1 week',
      worse: '',
      history: '',
      goal: '',
    });
  });

  it('sums the form up in two short lines', () => {
    const answers = readAnswers({
      areas: ['left_knee'],
      since: '3 weeks',
      worse: 'Running',
      history: 'Nothing to report',
      goal: 'Run without pain',
    });
    expect(formSummary({ answers, pain: 7 })).toEqual([
      'Left knee, pain 7 out of 10',
      'For 3 weeks, worse with running',
    ]);
    expect(formSummary({ answers: { ...answers, since: '' }, pain: null })).toEqual([
      'Left knee',
      'Worse with running',
    ]);
  });
});

describe('the pain line', () => {
  const at = (day: string) => new Date(`${day}T06:00:00Z`);

  it('puts scores in visit order and leaves out visits without one', () => {
    const points = painLine([
      { at: at('2026-12-10'), pain: 5 },
      { at: at('2026-12-01'), pain: 7 },
      { at: at('2026-12-05'), pain: null },
      { at: at('2026-12-15'), pain: 3 },
    ]);
    expect(points).toEqual([
      { day: '2026-12-01', pain: 7 },
      { day: '2026-12-10', pain: 5 },
      { day: '2026-12-15', pain: 3 },
    ]);
  });

  it('uses the day in India, not the day in UTC', () => {
    expect(painLine([{ at: new Date('2026-12-01T20:00:00Z'), pain: 4 }])).toEqual([
      { day: '2026-12-02', pain: 4 },
    ]);
  });

  it('works out the change from the first score to the latest', () => {
    expect(painChange([])).toBeNull();
    expect(painChange([{ day: '2026-12-01', pain: 7 }])).toBeNull();
    expect(
      painChange([
        { day: '2026-12-01', pain: 7 },
        { day: '2026-12-10', pain: 5 },
        { day: '2026-12-15', pain: 3 },
      ]),
    ).toEqual({ first: 7, last: 3, change: -4 });
  });

  it('says it in one sentence of fact', () => {
    const a = { day: '2026-12-01', pain: 7 };
    const b = { day: '2026-12-10', pain: 3 };
    expect(painSentence([])).toBe('No pain score has been written down yet.');
    expect(painSentence([a])).toBe('Pain was 7 out of 10 at the one visit with a score.');
    expect(painSentence([a, b])).toBe('Pain went from 7 to 3 out of 10 over 2 visits.');
    expect(painSentence([a, a])).toBe('Pain is 7 out of 10, the same as at the first of 2 visits.');
  });
});

describe('"Same as last time"', () => {
  it('copies the pain score, what was done and the next step from the note before', () => {
    expect(
      sameAsLast({ pain: 4, body: { done: 'Loaded strength work', next: 'Add load' } }),
    ).toEqual({ pain: 4, done: 'Loaded strength work', next: 'Add load' });
  });

  it('after a first visit, carries the pain score and the plan as the next step', () => {
    expect(
      sameAsLast({
        pain: 7,
        body: { movement: 'Limited', finding: 'Overload', plan: 'Twice a week for five weeks' },
      }),
    ).toEqual({ pain: 7, done: '', next: 'Twice a week for five weeks' });
  });

  it('has nothing to offer without an earlier note, or from an empty one', () => {
    expect(sameAsLast(null)).toBeNull();
    expect(sameAsLast({ pain: null, body: {} })).toBeNull();
    expect(sameAsLast({ pain: null, body: 'not an object' })).toBeNull();
  });

  it('copies a note that has only a pain score', () => {
    expect(sameAsLast({ pain: 0, body: {} })).toEqual({ pain: 0, done: '', next: '' });
  });
});

describe('session notes', () => {
  const id = '3f0e9c1e-6a3b-4a53-9d55-0d6c1f8f2a10';

  it('reads a stored note body, dropping what is empty or not text', () => {
    expect(readNoteBody({ done: ' Mobility ', next: '', plan: 5, other: 'x' })).toEqual({
      done: 'Mobility',
    });
    expect(readNoteBody(undefined)).toEqual({});
  });

  it('a first-visit note needs a finding and a plan', () => {
    const first = {
      kind: 'first',
      appointmentId: id,
      pain: 6,
      movement: '',
      strength: '',
      finding: 'Overload',
      plan: 'Twice a week',
      packageTypeId: null,
      exercises: [{ exerciseId: id, dose: '3 sets of 10' }],
    };
    expect(noteInputSchema.safeParse(first).success).toBe(true);
    expect(noteInputSchema.safeParse({ ...first, finding: ' ' }).success).toBe(false);
    expect(noteInputSchema.safeParse({ ...first, plan: '' }).success).toBe(false);
    expect(
      noteInputSchema.safeParse({ ...first, exercises: [...first.exercises, ...first.exercises] })
        .success,
    ).toBe(false);
  });

  it('a later note needs what was done; the pain score may be left out', () => {
    const later = { kind: 'later', appointmentId: id, pain: null, done: 'Strength work', next: '' };
    expect(noteInputSchema.safeParse(later).success).toBe(true);
    expect(noteInputSchema.safeParse({ ...later, done: '' }).success).toBe(false);
    expect(noteInputSchema.safeParse({ ...later, pain: 12 }).success).toBe(false);
  });

  it('is written by the person who gave the session, or the owner', () => {
    expect(writesThisNote({ role: 'physio', staffId: 'a' }, 'a')).toBe(true);
    expect(writesThisNote({ role: 'physio', staffId: 'a' }, 'b')).toBe(false);
    expect(writesThisNote({ role: 'coach', staffId: 'a' }, 'b')).toBe(false);
    expect(writesThisNote({ role: 'owner', staffId: 'a' }, 'b')).toBe(true);
  });

  it('belongs to a visit that happened', () => {
    const now = new Date('2026-12-18T06:00:00Z');
    const today = new Date('2026-12-18T10:00:00Z');
    const tomorrow = new Date('2026-12-19T06:00:00Z');
    expect(visitTakesNote({ status: 'done', startsAt: today }, now)).toBe(true);
    expect(visitTakesNote({ status: 'in_session', startsAt: today }, now)).toBe(true);
    expect(visitTakesNote({ status: 'booked', startsAt: today }, now)).toBe(true);
    expect(visitTakesNote({ status: 'booked', startsAt: tomorrow }, now)).toBe(false);
    expect(visitTakesNote({ status: 'cancelled', startsAt: today }, now)).toBe(false);
    expect(visitTakesNote({ status: 'no_show', startsAt: today }, now)).toBe(false);
  });
});

describe('small helpers', () => {
  it('shows only a first name on a client page', () => {
    expect(firstName('Arjun Mehta')).toBe('Arjun');
    expect(firstName('  Meera  ')).toBe('Meera');
  });

  it('adds up the sessions a client can still book', () => {
    expect(sessionsLeft([])).toBeNull();
    expect(
      sessionsLeft([
        {
          lines: [
            { bookable: true, left: 4, total: 10 },
            { bookable: false, left: 1, total: 3 },
          ],
        },
        { lines: [{ bookable: true, left: 2, total: 6 }] },
      ]),
    ).toEqual({ left: 6, total: 16 });
  });
});
