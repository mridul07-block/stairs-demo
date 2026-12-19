/**
 * The demo showcase, scene by scene: what the client should notice, which real screen and which
 * phone to show, what to press, what to say, and which WhatsApp messages appear. One person (the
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
  /** Show the buttons that send the timed messages under the phone. */
  sends?: boolean;
  /** What the presenter presses. */
  steps: string[];
  /** What the presenter says. */
  lines: string[];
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
    steps: ['Press “Start the story” when you are ready.'],
    lines: [
      'Ask: when someone messages you at 10 pm after seeing your ad, who answers?',
      'Ask: can a client buy one package with physio, massage and strength, and see what is left?',
      'Ask: when someone cancels an hour before, is the fee collected, or does it become an argument?',
      'Say: let me show you one client’s journey, from the ad to the payment, then your own screen.',
    ],
    messages: [],
  },
  {
    key: 'lead',
    short: 'Books at night',
    title: 'A new client books at 10:40 pm, on her own',
    notice: 'Nobody at the desk did anything. She booked herself, any time of day.',
    screen: () => '/leads',
    phone: 'story',
    steps: [
      'On the phone, press send. The message from the ad is already typed.',
      'Press “Book a visit”. Physiotherapy is already picked, because that is what the ad was for.',
      'Type a name, Continue, pick a time, Continue, Continue, then “Confirm booking”.',
    ],
    lines: [
      'The assistant answers in seconds, names the ad she came from, and books her.',
      'The price and the late-change rule are shown before she confirms.',
      'No health questions in the chat: those go in a private form, as Meta’s rules ask.',
    ],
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
    steps: ['The visit is open on the right: marked “New on WhatsApp”, with the price to collect.'],
    lines: ['The front desk sees every WhatsApp booking the moment it is made.'],
    messages: [],
  },
  {
    key: 'arrive',
    short: 'Health form',
    title: 'She fills in the health form on her phone',
    notice: 'No paper. The physio reads her answers before she walks in.',
    screen: visitOf,
    waitFor: 'visit',
    phone: 'story',
    steps: [
      'On the phone, tap the 📝 form link. Tap the knee, pick a few answers, tick the agreement, send.',
      'On the calendar, press “Check in”. The panel now says “Filled in. The physio can read it.”',
      'Press “Open … page” and scroll to Care: her answers and the body picture.',
    ],
    lines: [
      'The front desk sees only that the form is in, never what it says.',
      'Marketing can never open health answers at all. Each role sees only its part.',
    ],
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
    steps: [
      'Press “Sell a package”, choose “Fit2Run all-inclusive, 3 months”: ₹45,000, added up by itself.',
      'Choose UPI and sell. “Sessions left” shows five bars with one end date.',
      'Scroll to “Session history”: every session bought, booked and used is a line.',
    ],
    lines: [
      'If a client ever says “I had six sessions left”, you show them line by line.',
      'Lines are never changed, only added, so the count can always be explained.',
    ],
    messages: [],
  },
  {
    key: 'nudges',
    short: 'Reminders',
    title: 'WhatsApp keeps her coming back',
    notice: 'Reminders and nudges go out by themselves, at the right time.',
    screen: (ctx) => (ctx.story?.clientId ? `/clients/${ctx.story.clientId}` : null),
    waitFor: 'client',
    phone: 'story',
    sends: true,
    steps: [
      'Under the phone, press each button: Visit reminder, Few sessions left, Package ends soon, We miss you.',
    ],
    lines: [
      'Normally these go out on their own: the day before a visit, when two sessions are left, before a package ends, and when someone stops coming.',
      'Each one brings back money that would otherwise be forgotten.',
    ],
    messages: [
      '⏰ Visit reminder',
      '📦 Few sessions left',
      '⏳ Package ending soon',
      '👋 We miss you',
    ],
  },
  {
    key: 'late',
    short: 'Late change',
    title: 'A client changes a visit at the last minute',
    notice: 'The fee is shown before they agree. No arguments at the desk.',
    screen: (ctx) =>
      ctx.late ? `/calendar?day=${ctx.late.day}&visit=${ctx.late.visitId}` : '/calendar',
    phone: 'late',
    steps: [
      'On the phone (another client, with a visit today), type “Hi” and send.',
      'Press “Change or cancel”, open the form, keep “Move it to another time”, pick a time, Continue.',
      'Read the last screen aloud: a late fee of ₹600 applies. Then move the visit.',
    ],
    lines: [
      'The ₹600, the 24 hours, and ₹1,200 for the senior consultant are your settings. You change them yourself.',
    ],
    messages: ['🔁 Change or cancel form', '✅ Visit moved, with the fee'],
  },
  {
    key: 'questions',
    short: 'Questions',
    title: 'Questions answered, and a person when needed',
    notice: 'It answers from your own price list and settings, and hands over when asked.',
    screen: (ctx) => (ctx.story?.leadId ? `/leads?lead=${ctx.story.leadId}` : '/leads'),
    phone: 'story',
    steps: [
      'On the phone, type “What are your prices?” and send. Then “Where are your branches?”.',
      'Then type “I want to talk to someone”. The chat passes to the front desk and the assistant goes quiet.',
    ],
    lines: [
      'It never invents an answer: prices, branches and hours come from your settings.',
      'Words like “chest pain” get an emergency reply at once and alert your team.',
    ],
    messages: ['💳 Price list', '📍 Branches', '🙋 Handed to the team', '⚠️ Emergency reply'],
  },
  {
    key: 'owner',
    short: 'Owner’s Home',
    title: 'The owner’s morning: the whole business on one screen',
    notice: 'Where money is leaking, and what to do about it, every morning.',
    screen: () => '/home',
    phone: null,
    steps: [
      'Today across all five branches, moving while you talk.',
      '“Needs your attention”: packages ending, packages gone quiet, fees not collected, leads waiting. Press one “See the list”.',
      'Scroll: this month against last month, where the money comes from, which hours are full.',
    ],
    lines: ['Every amount opens into names, so someone can act on it today.'],
    messages: [],
  },
  {
    key: 'team',
    short: 'Branches',
    title: 'Which branch needs help',
    notice: 'Koramangala is full, Whitefield has room: move people before hiring.',
    screen: () => '/team',
    phone: null,
    steps: ['Show how full each branch is, where there is room, and the “Next 4 weeks” sliders.'],
    lines: ['The suggestions come in order: move staff, run ads, then hire.'],
    messages: [],
  },
  {
    key: 'ads',
    short: 'Ads',
    title: 'Which ads bring paying clients',
    notice: 'From ad to paid package, with the cost at every step.',
    screen: () => '/marketing',
    phone: null,
    steps: ['Show the funnel and the cost per paying client for each ad.'],
    lines: ['Today you see messages; here you see which ad actually brings money.'],
    messages: [],
  },
  {
    key: 'summary',
    short: 'Evening summary',
    title: 'At 8 pm, the day arrives on the owner’s WhatsApp',
    notice: 'No need to open anything: the day comes to you.',
    screen: () => '/home',
    phone: 'owner',
    sends: true,
    steps: ['Under the phone, press “Evening summary”.'],
    lines: ['Visits done, missed, money collected, new enquiries and tomorrow, in one message.'],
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
    steps: ['Go down the list if they ask what else the assistant sends.'],
    lines: ['All of these are sent by the system itself, at the right moment.'],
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
    steps: ['Go through the five answers, then suggest the first step.'],
    lines: [
      'Be honest: bookings, the wallet, the fee rule and the WhatsApp chat really work today.',
      'The ad figures and history become real once your accounts are connected.',
    ],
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
