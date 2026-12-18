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

export const TEXT = {
  hello(name: string | null): string {
    return name ? `Hi ${name}.` : 'Hello, and welcome to STAIRS Physiotherapy & Fitness.';
  },

  /** The line a known client gets at the top of the menu. */
  balance(wallet: WalletWords, today: string): string {
    const words = sessionsWords(wallet.sessions);
    if (!words) return 'You have no sessions left in a package right now.';
    return wallet.expiresOn
      ? `You have ${words} left, valid until ${dateLabel(wallet.expiresOn, today)}.`
      : `You have ${words} left.`;
  },

  nextVisit(
    visit: { day: string; startMin: number; serviceName: string; staffName: string },
    today: string,
  ): string {
    return `Your next visit is ${whenWords(visit.day, visit.startMin, today)}: ${inSentence(visit.serviceName)} with ${first(visit.staffName)}.`;
  },

  menuAsk: 'What would you like to do?',
  menu: [
    { id: 'menu.book', title: 'Book a visit' },
    { id: 'menu.change', title: 'Change or cancel' },
    { id: 'menu.talk', title: 'Talk to us' },
  ],

  bookBody: 'Pick a branch, a day and a time. It takes about a minute.',
  bookCta: 'Book a visit',
  changeBody:
    'Choose the visit, then move it to another time or cancel it. Any fee is shown before you confirm.',
  changeCta: 'Change or cancel',
  nothingToChange: 'You have no visits booked at the moment.',

  urgent:
    'This sounds urgent. Please call 112 or go to the nearest emergency room now. I am an automatic assistant and cannot help with this, but I have alerted our team.',

  thanks: 'You are welcome.',
  unknown:
    'I can help you book or change a visit, and answer questions about our branches, opening hours and prices.',

  prices(services: { name: string; pricePaise: number }[]): string {
    const list = services.map((item) => `${item.name}: ${rupees(item.pricePaise)}`).join('\n');
    return `One session costs:\n${list}\nPackages cost less per session. The front desk can tell you which one suits you.`;
  },

  where(branches: { name: string; address: string | null }[]): string {
    return `We have ${String(branches.length)} branches in Bengaluru:\n${branches
      .map((branch) => (branch.address ? `${branch.name}: ${branch.address}` : branch.name))
      .join('\n')}`;
  },

  services(names: string[]): string {
    return `We offer ${names.slice(0, -1).join(', ')} and ${names.at(-1) ?? ''}. Your first visit is an assessment with a physiotherapist, who then plans the rest with you.`;
  },

  /** The four short questions for someone new. None is about health. */
  askWants: 'What are you looking for?',
  askWantsButton: 'Choose',
  askBranch: 'Which branch is easiest for you?',
  askBranchButton: 'Choose a branch',
  askSoon: 'How soon would you like to come in?',
  soon: [
    { id: 'q.soon.this_week', title: 'This week' },
    { id: 'q.soon.next_week', title: 'Next week' },
    { id: 'q.soon.looking', title: 'Just looking' },
  ],
  askBefore: 'Have you been to STAIRS before?',
  before: [
    { id: 'q.before.yes', title: 'Yes' },
    { id: 'q.before.no', title: 'No, first time' },
  ],
  readyToBook: 'Thank you. You can book your first visit here, at a time that suits you.',
  noHurry:
    'No hurry. When you are ready, you can book here in about a minute, or just ask me a question.',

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
    return `Booked: ${inSentence(input.serviceName)} at ${input.branchName}, ${whenWords(input.day, input.startMin, input.today)}, with ${first(input.staffName)}.\n${input.pay}\n${input.rule}`;
  },

  formLink(url: string): string {
    return `Before you come, please fill in this short form. It takes two minutes and your physiotherapist reads it before your visit:\n${url}`;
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
    return `Your visit ${whenWords(input.day, input.startMin, input.today)} is cancelled.${fee}${input.credit ? ` ${input.credit}` : ''}`;
  },

  moved(input: {
    day: string;
    startMin: number;
    today: string;
    staffName: string;
    feePaise: number;
  }): string {
    const fee =
      input.feePaise > 0 ? ` A late fee of ${rupees(input.feePaise)} has been added.` : '';
    return `Done. Your visit is now ${whenWords(input.day, input.startMin, input.today)}, with ${first(input.staffName)}.${fee}`;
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
      ? `This visit is less than ${String(noticeHours)} hours away, so changing or cancelling it brings a late fee of ${rupees(feePaise)}.`
      : `This visit is less than ${String(noticeHours)} hours away. Please tell us at once if you cannot come.`;
  }
  return feePaise > 0
    ? `You can change or cancel free of charge until ${String(noticeHours)} hours before. After that a late fee of ${rupees(feePaise)} applies.`
    : `Please tell us at least ${String(noticeHours)} hours before if you need to change it.`;
}

/** The same words with a capital first letter, for the top of a screen. */
export function capital(words: string): string {
  return words.charAt(0).toUpperCase() + words.slice(1);
}
