import type { Settings } from '@/modules/settings';
import type { InboundContent } from './inbound';
import { intentOf, isUrgent, yesNo, type Intent } from './intent';
import type { Outgoing } from './outgoing';
import { first, TEXT, type WalletWords } from './texts';

/**
 * The assistant, as one pure function: given who is writing, what we know about them and what
 * they just sent, it returns what to say and what to remember. It never invents an answer: it
 * picks from fixed replies and facts read from the database. Slots, prices, balances and fees
 * are worked out by code elsewhere.
 */

export const QUESTIONS = ['wants', 'branch', 'soon', 'before'] as const;
export type Question = (typeof QUESTIONS)[number];

/** What is kept on the conversation between messages. */
export interface Step {
  ask?: Question;
}

export interface LeadAnswers {
  wants: string | null;
  branchId: string | null;
  howSoon: string | null;
  beenBefore: boolean | null;
}

export interface BotContext {
  today: string;
  /** The name WhatsApp shows for the person, when it gives one. */
  displayName: string | null;
  /** Set when this person is a client. */
  client: null | {
    firstName: string;
    wallet: WalletWords;
    next: { day: string; startMin: number; serviceName: string; staffName: string } | null;
    upcoming: number;
  };
  /** Set when they are not a client yet. */
  lead: LeadAnswers | null;
  step: Step | null;
  branches: { id: string; slug: string; name: string; address: string | null }[];
  services: { key: string; name: string; pricePaise: number; bookable: boolean }[];
  settings: Pick<Settings, 'bot.answer_hours' | 'bot.handoff_line' | 'bot.emergency_words'>;
  /** A label from the optional AI second opinion, used only where the word rules say "unknown". */
  hint?: Intent | null;
}

export interface Decision {
  say: Outgoing[];
  /** The conversation's new step; null clears it; left out keeps it. */
  step?: Step | null;
  /** Answers to save on the lead. */
  lead?: Partial<LeadAnswers>;
  /** A person must take this chat over; the assistant goes quiet. */
  handOff?: boolean;
  /** Urgent words were used: staff are alerted at once. */
  urgent?: boolean;
  /** All four questions are answered: the lead is qualified. */
  qualified?: boolean;
}

/** What someone new can say they want. Not health questions: the kind of help, nothing more. */
export const WANTS = [
  { id: 'q.wants.physio', title: 'Physiotherapy', value: 'Physiotherapy' },
  { id: 'q.wants.massage', title: 'Sports massage', value: 'Sports massage' },
  { id: 'q.wants.strength', title: 'Strength training', value: 'Strength training' },
  { id: 'q.wants.running', title: 'Running (Fit2Run)', value: 'Running' },
  { id: 'q.wants.nutrition', title: 'Nutrition plan', value: 'Nutrition' },
  { id: 'q.wants.unsure', title: 'Not sure yet', value: 'Not sure yet' },
] as const;

/** Words that pick one of the choices above when someone types instead of pressing. */
const WANT_WORDS: readonly (readonly [string, readonly string[]])[] = [
  ['q.wants.physio', ['physio']],
  ['q.wants.massage', ['massage']],
  ['q.wants.strength', ['strength', 'gym', 'training', 'coach']],
  ['q.wants.running', ['run', 'marathon', 'fit2run']],
  ['q.wants.nutrition', ['nutrition', 'diet']],
  ['q.wants.unsure', ['not sure', "don't know", 'dont know']],
];

const SOON: Record<string, string> = {
  this_week: 'This week',
  next_week: 'Next week',
  looking: 'Just looking',
};

const bookForm: Outgoing = {
  kind: 'form',
  form: 'booking',
  body: TEXT.bookBody,
  cta: TEXT.bookCta,
};
const changeForm: Outgoing = {
  kind: 'form',
  form: 'change',
  body: TEXT.changeBody,
  cta: TEXT.changeCta,
};

function nextQuestion(answers: LeadAnswers): Question | null {
  if (!answers.wants) return 'wants';
  if (!answers.branchId) return 'branch';
  if (!answers.howSoon) return 'soon';
  if (answers.beenBefore === null) return 'before';
  return null;
}

function ask(question: Question, context: BotContext): Outgoing {
  switch (question) {
    case 'wants':
      return {
        kind: 'list',
        body: TEXT.askWants,
        button: TEXT.askWantsButton,
        rows: WANTS.map(({ id, title }) => ({ id, title })),
      };
    case 'branch':
      return {
        kind: 'list',
        body: TEXT.askBranch,
        button: TEXT.askBranchButton,
        rows: context.branches.map((branch) => ({
          id: `q.branch.${branch.slug}`,
          title: branch.name,
        })),
      };
    case 'soon':
      return { kind: 'buttons', body: TEXT.askSoon, buttons: [...TEXT.soon] };
    case 'before':
      return { kind: 'buttons', body: TEXT.askBefore, buttons: [...TEXT.before] };
  }
}

/** An answer given by pressing a button or a list row. */
function pressedAnswer(id: string, context: BotContext): Partial<LeadAnswers> | null {
  const [, question, value] = id.split('.');
  if (!question || !value) return null;
  if (question === 'wants') {
    const picked = WANTS.find((item) => item.id === id);
    return picked ? { wants: picked.value } : null;
  }
  if (question === 'branch') {
    const picked = context.branches.find((branch) => branch.slug === value);
    return picked ? { branchId: picked.id } : null;
  }
  if (question === 'soon') return SOON[value] ? { howSoon: SOON[value] } : null;
  if (question === 'before') return { beenBefore: value === 'yes' };
  return null;
}

/** An answer typed in words while a question is open. */
function typedAnswer(
  text: string,
  open: Question,
  context: BotContext,
): Partial<LeadAnswers> | null {
  const said = text.toLowerCase();
  if (open === 'wants') {
    const found = WANT_WORDS.find(([, words]) => words.some((word) => said.includes(word)));
    const picked = found ? WANTS.find((item) => item.id === found[0]) : undefined;
    return picked ? { wants: picked.value } : null;
  }
  if (open === 'branch') {
    const picked = context.branches.find((branch) => said.includes(branch.name.toLowerCase()));
    return picked ? { branchId: picked.id } : null;
  }
  if (open === 'soon') {
    if (/\b(today|tomorrow|this week|asap|soon|now)\b/.test(said)) return { howSoon: 'This week' };
    if (/\bnext week\b/.test(said)) return { howSoon: 'Next week' };
    if (/\b(looking|later|not sure|browsing)\b/.test(said)) return { howSoon: 'Just looking' };
    return null;
  }
  const answer = yesNo(text);
  return answer === null ? null : { beenBefore: answer };
}

function factAnswer(intent: Intent, context: BotContext): Outgoing | null {
  const bookable = context.services.filter((service) => service.bookable);
  switch (intent) {
    case 'hours':
      return { kind: 'text', body: context.settings['bot.answer_hours'] };
    case 'prices':
      return { kind: 'text', body: TEXT.prices(bookable) };
    case 'where':
      return { kind: 'text', body: TEXT.where(context.branches) };
    case 'services':
      return {
        kind: 'text',
        body: TEXT.services(WANTS.slice(0, 5).map((item) => item.title.toLowerCase())),
      };
    case 'thanks':
      return { kind: 'text', body: TEXT.thanks };
    default:
      return null;
  }
}

function clientMenu(context: BotContext, greet: boolean): Outgoing {
  const client = context.client;
  const lines = client
    ? [
        ...(greet ? [TEXT.hello(client.firstName)] : []),
        TEXT.balance(client.wallet, context.today),
        ...(client.next ? [TEXT.nextVisit(client.next, context.today)] : []),
        TEXT.menuAsk,
      ]
    : [TEXT.menuAsk];
  return { kind: 'buttons', body: lines.join(' '), buttons: [...TEXT.menu] };
}

/** The word rules' answer, or the second opinion where they had none. */
function withHint(intent: Intent, context: BotContext): Intent {
  return intent === 'unknown' && context.hint ? context.hint : intent;
}

function decideForClient(context: BotContext, content: InboundContent): Decision {
  const client = context.client;
  if (!client) return { say: [] };
  const pressed = content.type === 'button' || content.type === 'list' ? content.id : null;
  const intent = content.type === 'text' ? withHint(intentOf(content.text), context) : 'unknown';

  if (pressed === 'menu.book' || intent === 'book') return { say: [bookForm] };
  if (pressed === 'menu.change' || intent === 'change') {
    return client.upcoming > 0
      ? { say: [changeForm] }
      : { say: [{ kind: 'text', body: TEXT.nothingToChange }, bookForm] };
  }
  if (pressed === 'menu.talk' || intent === 'person') {
    return { say: [{ kind: 'text', body: context.settings['bot.handoff_line'] }], handOff: true };
  }
  if (intent === 'balance') return { say: [clientMenu(context, false)] };
  const fact = factAnswer(intent, context);
  if (fact) return { say: [fact] };
  if (intent === 'unknown' && content.type === 'text') {
    return { say: [{ kind: 'text', body: TEXT.unknown }, clientMenu(context, false)] };
  }
  return { say: [clientMenu(context, true)] };
}

function decideForNewPerson(context: BotContext, content: InboundContent): Decision {
  const known: LeadAnswers = context.lead ?? {
    wants: null,
    branchId: null,
    howSoon: null,
    beenBefore: null,
  };
  const open = context.step?.ask ?? null;
  const pressed = content.type === 'button' || content.type === 'list' ? content.id : null;
  const text = content.type === 'text' ? content.text : null;

  if (pressed === 'menu.book') return { say: [bookForm] };
  if (pressed === 'menu.talk') {
    return { say: [{ kind: 'text', body: context.settings['bot.handoff_line'] }], handOff: true };
  }

  const answered =
    (pressed ? pressedAnswer(pressed, context) : null) ??
    (text && open ? typedAnswer(text, open, context) : null);
  const answers = { ...known, ...answered };
  const intent = text && !answered ? withHint(intentOf(text), context) : 'unknown';

  if (intent === 'person') {
    return { say: [{ kind: 'text', body: context.settings['bot.handoff_line'] }], handOff: true };
  }
  // Someone who wants to book is never made to answer questions first.
  if (intent === 'book') return { say: [bookForm], step: null };

  const say: Outgoing[] = [];
  const firstContact = !open && !known.wants && !answered;
  const fact = factAnswer(intent, context);
  if (firstContact && intent !== 'thanks') {
    const name = first(context.displayName);
    say.push({
      kind: 'text',
      body: `${TEXT.hello(name || null)} I can help you book a visit, and answer questions about our branches, hours and prices.`,
    });
  }
  if (fact) say.push(fact);
  else if (!firstContact && !answered && text) say.push({ kind: 'text', body: TEXT.unknown });

  const next = nextQuestion(answers);
  if (next) {
    say.push(ask(next, context));
    return { say, lead: answered ?? undefined, step: { ask: next } };
  }
  // All four are answered. Offer the booking form once, when the last answer arrives.
  if (answered) {
    const waiting = answers.howSoon === 'Just looking';
    say.push({ kind: 'text', body: waiting ? TEXT.noHurry : TEXT.readyToBook }, bookForm);
    return { say, lead: answered, step: null, qualified: true };
  }
  if (say.length === 0 || intent === 'greeting' || intent === 'unknown') {
    say.push({
      kind: 'buttons',
      body: TEXT.menuAsk,
      buttons: [TEXT.menu[0], TEXT.menu[2]],
    });
  }
  return { say };
}

export function decide(context: BotContext, content: InboundContent): Decision {
  // Urgent words come before everything else, for clients and new people alike.
  if (content.type === 'text' && isUrgent(content.text, context.settings['bot.emergency_words'])) {
    return { say: [{ kind: 'text', body: TEXT.urgent }], handOff: true, urgent: true };
  }
  // A finished form needs no reply here: the form itself sent the confirmation.
  if (content.type === 'form') return { say: [] };
  return context.client ? decideForClient(context, content) : decideForNewPerson(context, content);
}
