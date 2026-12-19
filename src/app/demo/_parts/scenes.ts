/**
 * The demo showcase, scene by scene: what the client should notice, which real screen and which
 * phone to show, and which WhatsApp messages appear. What the presenter presses and says is in
 * docs/runbooks/demo-script.md, never on the page: the client sees the page too. One person (the
 * "story" phone) goes through every scene, so later scenes open on what earlier ones made.
 */

export interface DemoContext {
  /** The story person's test phone, once a run has started. */
  run: string | null;
  /** What the story person's first message says (the ad's prefilled text). */
  say: string;
  story: {
    clientId: string | null;
    leadId: string | null;
    clientName: string | null;
    visit: { id: string; day: string } | null;
  } | null;
  /** A client whose visit is less than the notice away, for the late change. */
  late: { clientId: string; clientName: string; visitId: string; day: string } | null;
}

export type Card = 'intro' | 'messages' | 'close';
export type PhoneOf = 'story' | 'late' | 'owner' | null;
export type SendKey =
  'visit_reminder' | 'sessions_low' | 'package_ending' | 'missed_you' | 'day_summary';

export interface Scene {
  key: string;
  /** Short name in the scene list. */
  short: string;
  title: string;
  /** The one thing the client should take away. Shown to everyone. */
  notice: string;
  /** A real screen of the app, or a card drawn by the showcase. */
  screen: ((ctx: DemoContext) => string | null) | null;
  card?: Card;
  phone: PhoneOf;
  /** The timed messages this scene sends from buttons under the phone. */
  sends?: readonly SendKey[];
  /** The WhatsApp messages this scene shows. */
  messages: string[];
  /** Shown instead of the screen until the story has got this far. */
  waitFor?: 'client' | 'visit';
}

const visitOf = (ctx: DemoContext) =>
  ctx.story?.visit ? `/calendar?day=${ctx.story.visit.day}&visit=${ctx.story.visit.id}` : null;

export const SCENES: readonly Scene[] = [
  {
    key: 'start',
    short: 'Welcome',
    title: 'One system for all five STAIRS branches',
    notice: 'Your branches, services and prices are real. Every person and figure is sample data.',
    screen: null,
    card: 'intro',
    phone: null,
    messages: [],
  },
  {
    key: 'lead',
    short: 'Books at night',
    title: 'A new client books at 10:40 pm, on her own',
    notice: 'Nobody at the desk did anything. She booked herself, any time of day.',
    screen: () => '/leads',
    phone: 'story',
    messages: [
      'Welcome, naming the ad',
      '📅 Book a visit form',
      '✅ Visit confirmed',
      '📍 Map pin',
      '📝 Health form link',
    ],
  },
  {
    key: 'calendar',
    short: 'On the calendar',
    title: 'Her visit is already on the calendar',
    notice: 'No copying from WhatsApp into a register. It is simply there.',
    screen: visitOf,
    waitFor: 'visit',
    phone: 'story',
    messages: [],
  },
  {
    key: 'reminder',
    short: 'Reminder',
    title: 'The day before, a reminder on WhatsApp',
    notice: 'Fewer no-shows: every client is reminded before the visit, by itself.',
    screen: visitOf,
    waitFor: 'visit',
    phone: 'story',
    sends: ['visit_reminder'],
    messages: ['⏰ Visit reminder'],
  },
  {
    key: 'arrive',
    short: 'Health form',
    title: 'She fills in the health form on her phone',
    notice: 'No paper. The physio reads her answers before she walks in.',
    screen: visitOf,
    waitFor: 'visit',
    phone: 'story',
    messages: ['📝 The health form, opened from the link'],
  },
  {
    key: 'package',
    short: 'Buys a package',
    title: 'She buys a package: one payment, five services',
    notice: 'One wallet for every service, and every session on record.',
    screen: (ctx) => (ctx.story?.clientId ? `/clients/${ctx.story.clientId}` : null),
    waitFor: 'client',
    phone: 'story',
    messages: [],
  },
  {
    key: 'nudges',
    short: 'Coming back',
    title: 'WhatsApp keeps her coming back',
    notice: 'Nudges go out by themselves, so packages get used and renewed.',
    screen: (ctx) => (ctx.story?.clientId ? `/clients/${ctx.story.clientId}` : null),
    waitFor: 'client',
    phone: 'story',
    sends: ['sessions_low', 'package_ending', 'missed_you'],
    messages: ['📦 Few sessions left', '⏳ Package ending soon', '👋 We miss you'],
  },
  {
    key: 'late',
    short: 'Late change',
    title: 'A client changes a visit at the last minute',
    notice: 'The fee is shown before they agree. No arguments at the desk.',
    screen: (ctx) =>
      ctx.late ? `/calendar?day=${ctx.late.day}&visit=${ctx.late.visitId}` : '/calendar',
    phone: 'late',
    messages: ['🔁 Change or cancel form', '✅ Visit moved, with the fee'],
  },
  {
    key: 'questions',
    short: 'Questions',
    title: 'Questions answered, and a person when needed',
    notice: 'It answers from your own price list and settings, and hands over when asked.',
    screen: (ctx) => (ctx.story?.leadId ? `/leads?lead=${ctx.story.leadId}` : '/leads'),
    phone: 'story',
    messages: ['💳 Price list', '📍 Branches', '🙋 Handed to the team', '⚠️ Emergency reply'],
  },
  {
    key: 'owner',
    short: 'Owner’s Home',
    title: 'The owner’s morning: the whole business on one screen',
    notice: 'Where money is leaking, and what to do about it, every morning.',
    screen: () => '/home',
    phone: null,
    messages: [],
  },
  {
    key: 'team',
    short: 'Branches',
    title: 'Which branch needs help',
    notice: 'Koramangala is full, Whitefield has room: move people before hiring.',
    screen: () => '/team',
    phone: null,
    messages: [],
  },
  {
    key: 'ads',
    short: 'Ads',
    title: 'Which ads bring paying clients',
    notice: 'From ad to paid package, with the cost at every step.',
    screen: () => '/marketing',
    phone: null,
    messages: [],
  },
  {
    key: 'summary',
    short: 'Evening summary',
    title: 'At 8 pm, the day arrives on the owner’s WhatsApp',
    notice: 'No need to open anything: the day comes to you.',
    screen: () => '/home',
    phone: 'owner',
    sends: ['day_summary'],
    messages: ['📊 Evening summary'],
  },
  {
    key: 'messages',
    short: 'All messages',
    title: 'Every WhatsApp message, and when it goes',
    notice: 'Each message is written for STAIRS, warm and short, with the key facts in bold.',
    screen: null,
    card: 'messages',
    phone: null,
    messages: [],
  },
  {
    key: 'close',
    short: 'Next step',
    title: 'What changes for STAIRS',
    notice: 'Start with one branch for a month, then all five.',
    screen: null,
    card: 'close',
    phone: null,
    messages: [],
  },
];

/** Every WhatsApp message the system sends, for the "All messages" card. */
export const ALL_MESSAGES: readonly { what: string; when: string }[] = [
  { what: 'Welcome, naming the ad, with the booking form', when: 'Someone new writes “Hi”' },
  { what: '✅ Visit confirmed, 📍 map pin, 📝 health form link', when: 'Right after booking' },
  { what: '⏰ Visit reminder', when: 'The day before the visit' },
  { what: '🔁 Visit moved or cancelled, with any late fee', when: 'When they change or cancel' },
  { what: '📦 Few sessions left', when: 'When a package is nearly used' },
  { what: '⏳ Package ending soon', when: 'Before the package’s last day' },
  { what: '👋 We miss you', when: 'A client with sessions left stops coming' },
  { what: '💳 Prices, 📍 branches, ⏰ opening hours', when: 'When they ask' },
  { what: '🙋 Handed to the team', when: 'They ask for a person' },
  { what: '⚠️ Emergency reply', when: 'Urgent words like “chest pain”' },
  { what: '📊 Owner’s evening summary', when: '8 pm every day' },
];

/** The five problems and what the client saw, for the opening and closing cards. */
export const ANSWERS: readonly { problem: string; answer: string }[] = [
  { problem: 'Leads lost at night', answer: 'WhatsApp books them, any time' },
  { problem: 'Bookings typed in again', answer: 'The calendar fills itself' },
  { problem: 'Mixed packages are confusing', answer: 'One wallet, every session on record' },
  { problem: 'Late cancellations become arguments', answer: 'The rule is shown before they agree' },
  { problem: 'No view of all five branches', answer: 'One owner screen and an 8 pm summary' },
];
