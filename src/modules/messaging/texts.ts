import { clockOf, dateLabel, relativeDay, shortDay } from '@/lib/ist';
import { rupees } from '@/lib/money';

/**
 * Every sentence the assistant and the forms say, in one place and in STAIRS' own plain words.
 * No health questions and no advice: the chat is for booking, changing, and practical answers.
 */

export interface WalletWords {
  sessions: { name: string; left: number }[];
  expiresOn: string | null;
}

export function first(name: string | null | undefined): string {
  return (name ?? '').trim().split(/\s+/)[0] ?? '';
}

/** A service name as it reads inside a sentence: "Strength, one to one" becomes "strength (one to one)". */
export function inSentence(serviceName: string): string {
  const [main, ...rest] = serviceName.toLowerCase().split(', ');
  return rest.length > 0 ? `${main ?? ''} (${rest.join(', ')})` : (main ?? '');
}

/** "4 physiotherapy sessions and 2 sports massage sessions" */
export function sessionsWords(sessions: WalletWords['sessions']): string {
  const parts = sessions
    .filter((line) => line.left > 0)
    .map(
      (line) =>
        `${String(line.left)} ${inSentence(line.name)} ${line.left === 1 ? 'session' : 'sessions'}`,
    );
  if (parts.length === 0) return '';
  if (parts.length === 1) return parts[0] ?? '';
  return `${parts.slice(0, -1).join(', ')} and ${parts.at(-1) ?? ''}`;
}

export function whenWords(day: string, startMin: number, today: string): string {
  const rel = relativeDay(day, today);
  return `${rel === shortDay(day) ? rel : `${rel.toLowerCase()}, ${shortDay(day)}`} at ${clockOf(startMin)}`;
}

/**
 * WhatsApp formatting: *bold* for the one fact that matters, one emoji at the start of a line as
 * a marker (📅 when, 📍 where, 💳 money), short paragraphs. Button titles stay within 20 letters.
 */
export const TEXT = {
  hello(name: string | null): string {
    return name ? `Hi ${name} 👋` : 'Hello 👋';
  },

  /** The first reply to someone new. It sits on top of the booking form. */
  welcome(name: string | null, adName: string | null): string {
    const hi = `${name ? `Hi ${name} 👋` : 'Hello 👋'} Welcome to *STAIRS Physiotherapy & Fitness*.`;
    const ad = adName ? `\nThank you for your interest in “${adName}”.` : '';
    return `${hi}${ad}\n\nI am the STAIRS assistant. I can book your visit, share our prices and branches, or connect you with our team.`;
  },
  bookFirstVisit:
    '📅 Book your first visit in about a minute: choose a branch, a time that suits you, and who you would like to see.',
  bookAfterAnswer: '📅 Whenever you are ready, you can book your visit here in about a minute.',

  /** The line a known client gets at the top of the menu. */
  balance(wallet: WalletWords, today: string): string {
    const words = sessionsWords(wallet.sessions);
    if (!words) return 'You have no sessions left in a package at the moment.';
    return wallet.expiresOn
      ? `📦 You have *${words}* left, valid until ${dateLabel(wallet.expiresOn, today)}.`
      : `📦 You have *${words}* left.`;
  },

  nextVisit(
    visit: { day: string; startMin: number; serviceName: string; staffName: string },
    today: string,
  ): string {
    return `📅 Your next visit: *${whenWords(visit.day, visit.startMin, today)}*, ${inSentence(visit.serviceName)} with ${first(visit.staffName)}.`;
  },

  menuAsk: 'How can we help you today?',
  menu: [
    { id: 'menu.book', title: 'Book a visit' },
    { id: 'menu.change', title: 'Change or cancel' },
    { id: 'menu.talk', title: 'Talk to our team' },
  ],
  /** For someone who is not a client yet. */
  newMenu: [
    { id: 'menu.book', title: 'Book a visit' },
    { id: 'menu.prices', title: 'Prices' },
    { id: 'menu.talk', title: 'Talk to our team' },
  ],
  anythingElse: 'Is there anything else we can help you with?',

  bookBody: '📅 Choose a branch, a day and a time. It takes about a minute.',
  bookCta: 'Book a visit',
  changeBody:
    '🔁 Choose the visit you would like to move or cancel. Any fee is shown before you confirm.',
  changeCta: 'Change or cancel',
  nothingToChange: 'You have no upcoming visits at the moment.',

  urgent:
    'If this is a medical emergency, please call *112* (or *108* for an ambulance) or go to the nearest hospital now.\n\nThis assistant cannot give medical advice, but our team has been alerted and will get in touch shortly.',

  thanks: 'Thank you 🙏 We look forward to seeing you at STAIRS.',
  unknown:
    'Sorry, I did not quite catch that. I can help you book a visit, share our prices and branches, or connect you with our team.',

  prices(services: { name: string; pricePaise: number }[]): string {
    const list = services.map((item) => `• ${item.name}: *${rupees(item.pricePaise)}*`).join('\n');
    return `💳 *Price per session*\n${list}\n\nPackages bring the price per session down. Our front desk will gladly suggest the one that suits you.`;
  },

  where(branches: { name: string; address: string | null }[]): string {
    return `📍 *Our ${String(branches.length)} branches in Bengaluru*\n\n${branches
      .map((branch) =>
        branch.address ? `*${branch.name}*\n${branch.address}` : `*${branch.name}*`,
      )
      .join('\n\n')}`;
  },

  services(names: string[]): string {
    return `We offer ${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}.\n\nYour first visit starts with an assessment, and your therapist plans the next steps with you.`;
  },

  /** After a booking made in the form. */
  booked(input: {
    serviceName: string;
    branchName: string;
    day: string;
    startMin: number;
    staffName: string;
    today: string;
    pay: string;
    rule: string;
  }): string {
    return [
      '✅ *Your visit is confirmed*',
      '',
      `🩺 ${capital(inSentence(input.serviceName))} with ${first(input.staffName)}`,
      `📅 ${capital(whenWords(input.day, input.startMin, input.today))}`,
      `📍 STAIRS ${input.branchName}`,
      `💳 ${input.pay}`,
      '',
      input.rule,
    ].join('\n');
  },

  formLink(url: string): string {
    return `📝 *One small step before your visit*\nPlease fill in this two-minute form, so your physiotherapist can prepare for you:\n${url}`;
  },

  cancelled(input: {
    day: string;
    startMin: number;
    today: string;
    feePaise: number;
    credit: string;
  }): string {
    const fee =
      input.feePaise > 0 ? ` A late fee of ${rupees(input.feePaise)} has been added.` : '';
    return `Your visit ${whenWords(input.day, input.startMin, input.today)} has been cancelled.${fee}${input.credit ? ` ${input.credit}` : ''}\n\nWe hope to see you soon. Reply here any time to book again.`;
  },

  moved(input: {
    day: string;
    startMin: number;
    today: string;
    staffName: string;
    feePaise: number;
  }): string {
    const fee =
      input.feePaise > 0 ? `\nA late fee of ${rupees(input.feePaise)} has been added.` : '';
    return `✅ *Your visit has been moved*\n📅 ${capital(whenWords(input.day, input.startMin, input.today))} with ${first(input.staffName)}${fee}`;
  },
} as const;

/** What a cancellation or a move will cost, said before the person confirms. */
export function costWords(
  outcome: { late: boolean; feePaise: number; credit: 'release' | 'use' | 'none' },
  noticeHours: number,
  doing: 'cancel' | 'move',
): string {
  if (!outcome.late) {
    return doing === 'cancel'
      ? `There is no fee: the visit you have now is more than ${String(noticeHours)} hours away.${outcome.credit === 'release' ? ' Your session goes back into your package.' : ''}`
      : `There is no fee: the visit you have now is more than ${String(noticeHours)} hours away.`;
  }
  const fee =
    outcome.feePaise > 0
      ? `This visit is less than ${String(noticeHours)} hours away, so a late fee of ${rupees(outcome.feePaise)} applies.`
      : `This visit is less than ${String(noticeHours)} hours away.`;
  if (doing === 'move') return `${fee} Your session stays booked for the new time.`;
  const credit =
    outcome.credit === 'release'
      ? ' Your session goes back into your package.'
      : outcome.credit === 'use'
        ? ' The session will count as used.'
        : '';
  return `${fee}${credit}`;
}

/** The rule every booking confirmation ends with. `inside` is a visit already within the notice. */
export function ruleWords(noticeHours: number, feePaise: number, inside = false): string {
  if (inside) {
    return feePaise > 0
      ? `ℹ️ This visit is less than ${String(noticeHours)} hours away, so changing or cancelling it brings a late fee of ${rupees(feePaise)}.`
      : `ℹ️ This visit is less than ${String(noticeHours)} hours away. Please let us know straight away if you cannot make it.`;
  }
  return feePaise > 0
    ? `ℹ️ You can change or cancel free of charge up to ${String(noticeHours)} hours before. After that, a late fee of ${rupees(feePaise)} applies.`
    : `ℹ️ If you need to change it, please let us know at least ${String(noticeHours)} hours before.`;
}

/** The same words with a capital first letter, for the top of a screen. */
export function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}
