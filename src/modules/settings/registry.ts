import { z } from 'zod';

/**
 * Every business rule STAIRS can change, with the value used until they change it. Code never
 * holds one of these as a constant: it asks for the setting.
 */
const wholeNumber = (min: number, max: number) => z.number().int().min(min).max(max);
/** A sentence or two that people can rewrite. */
const shortText = z.string().trim().min(1).max(600);

export const SETTINGS = {
  'cancel.notice_hours': {
    group: 'Cancelling',
    label: 'Notice needed to cancel without a fee',
    unit: 'hours',
    schema: wholeNumber(0, 168),
    default: 24,
  },
  'cancel.late_releases_credit': {
    group: 'Cancelling',
    label: 'A late cancellation gives the session back',
    unit: 'yes or no',
    schema: z.boolean(),
    default: true,
  },
  'fee.late_cancel_paise': {
    group: 'Cancelling',
    label: 'Late cancellation fee',
    unit: 'rupees',
    schema: wholeNumber(0, 10_000_000),
    default: 60_000,
  },
  'fee.late_cancel_senior_paise': {
    group: 'Cancelling',
    label: 'Late cancellation fee with the senior consultant',
    unit: 'rupees',
    schema: wholeNumber(0, 10_000_000),
    default: 120_000,
  },
  'no_show.uses_credit': {
    group: 'No-shows',
    label: 'A no-show uses the session',
    unit: 'yes or no',
    schema: z.boolean(),
    default: true,
  },
  'fee.no_show_paise': {
    group: 'No-shows',
    label: 'No-show fee (0 for none)',
    unit: 'rupees',
    schema: wholeNumber(0, 10_000_000),
    default: 0,
  },
  'booking.grid_minutes': {
    group: 'Booking',
    label: 'Visits start every',
    unit: 'minutes',
    schema: z.union([z.literal(15), z.literal(30), z.literal(60)]),
    default: 30,
  },
  'booking.days_ahead': {
    group: 'Booking',
    label: 'How far ahead clients can book on WhatsApp',
    unit: 'days',
    schema: wholeNumber(1, 60),
    default: 14,
  },
  'booking.hold_minutes': {
    group: 'Booking',
    label: 'How long a time is kept while someone finishes booking on WhatsApp',
    unit: 'minutes',
    schema: wholeNumber(2, 30),
    default: 10,
  },
  'capacity.target_fullness_pct': {
    group: 'Team',
    label: 'How full a branch should be',
    unit: 'percent',
    schema: wholeNumber(40, 100),
    default: 80,
  },
  'team.book_again_days': {
    group: 'Team',
    label: 'A client has "booked again" when their next visit is within',
    unit: 'days',
    schema: wholeNumber(1, 60),
    default: 14,
  },
  'team.note_hours': {
    group: 'Team',
    label: 'A session note is on time when it is written within',
    unit: 'hours',
    schema: wholeNumber(1, 168),
    default: 24,
  },
  'marketing.dearer_pct': {
    group: 'Marketing',
    label: 'An ad is "poor value" when a new client costs this much of the best ad\'s cost',
    unit: 'percent',
    schema: wholeNumber(110, 500),
    default: 150,
  },
  'links.intake_days': {
    group: 'Client links',
    label: 'The link to the form before a first visit works for',
    unit: 'days',
    schema: wholeNumber(1, 60),
    default: 7,
  },
  'links.plan_days': {
    group: 'Client links',
    label: "The link to a client's own plan page works for",
    unit: 'days',
    schema: wholeNumber(1, 365),
    default: 90,
  },
  'packages.ending_soon_days': {
    group: 'Packages',
    label: 'A package "ends soon" when it has this many days left',
    unit: 'days',
    schema: wholeNumber(1, 60),
    default: 14,
  },
  'clients.quiet_days': {
    group: 'Packages',
    label: 'A client has "gone quiet" after this many days without a visit',
    unit: 'days',
    schema: wholeNumber(7, 120),
    default: 21,
  },
  'messages.reminder_hours': {
    group: 'Messages',
    label: 'Send the reminder this long before a visit',
    unit: 'hours',
    schema: wholeNumber(1, 72),
    default: 24,
  },
  'messages.low_sessions': {
    group: 'Messages',
    label: 'Tell the client when this many sessions are left',
    unit: 'sessions',
    schema: wholeNumber(1, 10),
    default: 2,
  },
  'messages.from_hour': {
    group: 'Messages',
    label: 'Do not message clients before',
    unit: 'hour of the day (24 hour clock)',
    schema: wholeNumber(0, 23),
    default: 8,
  },
  'messages.until_hour': {
    group: 'Messages',
    label: 'Do not message clients from',
    unit: 'hour of the day (24 hour clock)',
    schema: wholeNumber(1, 24),
    default: 20,
  },
  'messages.summary_hour': {
    group: 'Messages',
    label: "Send the owner's evening summary at",
    unit: 'hour of the day (24 hour clock)',
    schema: wholeNumber(0, 23),
    default: 20,
  },
  'bot.answer_hours': {
    group: 'WhatsApp assistant',
    label: 'What the assistant says when asked about opening hours',
    unit: 'text',
    schema: shortText,
    default: '⏰ We are open Monday to Saturday, 8 am to 7 pm, and closed on Sundays.',
  },
  'bot.handoff_line': {
    group: 'WhatsApp assistant',
    label: 'What the assistant says when it passes the chat to a person',
    unit: 'text',
    schema: shortText,
    default:
      'Thank you 🙏 I have passed your chat to our front desk team, and they will reply here shortly (Monday to Saturday, 8 am to 7 pm).',
  },
  'bot.emergency_words': {
    group: 'WhatsApp assistant',
    label: 'Words that mean "get urgent help" (separated by commas)',
    unit: 'text',
    schema: shortText,
    default:
      "chest pain, can't breathe, cannot breathe, trouble breathing, fainted, unconscious, stroke, heavy bleeding, severe bleeding, suicidal, lost control of my bladder, lost control of my bowel, can't feel my legs, cannot feel my legs, emergency",
  },
} as const satisfies Record<
  string,
  { group: string; label: string; unit: string; schema: z.ZodType; default: unknown }
>;

export type SettingKey = keyof typeof SETTINGS;
export type SettingValue<K extends SettingKey> = z.infer<(typeof SETTINGS)[K]['schema']>;
export type Settings = { [K in SettingKey]: SettingValue<K> };

export const SETTING_KEYS = Object.keys(SETTINGS) as SettingKey[];

/** The values in force: each default, replaced by a stored value when that value is valid. */
export function resolveSettings(stored: Record<string, unknown>): Settings {
  const out: Record<string, unknown> = {};
  for (const key of SETTING_KEYS) {
    const definition = SETTINGS[key];
    const parsed = key in stored ? definition.schema.safeParse(stored[key]) : null;
    out[key] = parsed?.success ? parsed.data : definition.default;
  }
  return out as Settings;
}
