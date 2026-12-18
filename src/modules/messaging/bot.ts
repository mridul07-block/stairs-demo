import type { Settings } from '@/modules/settings';
import type { InboundContent } from './inbound';
import { intentOf, isUrgent, type Intent } from './intent';
import type { Outgoing } from './outgoing';
import { first, TEXT, type WalletWords } from './texts';

/**
 * The assistant, as one pure function: given who is writing, what we know about them and what
 * they just sent, it returns what to say and what to remember. It never invents an answer: it
 * picks from fixed replies and facts read from the database. Slots, prices, balances and fees
 * are worked out by code elsewhere.
 */

/** What is kept on the conversation between messages. */
export interface Step {
  /** The welcome has been sent, so it is not sent again. */
  greeted?: boolean;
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
  /** The ad a new person came from, when they came from one. */
  adName: string | null;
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
  /** A person must take this chat over; the assistant goes quiet. */
  handOff?: boolean;
  /** Urgent words were used: staff are alerted at once. */
  urgent?: boolean;
}

/** The kinds of help STAIRS offers, for the "what do you offer" answer. */
const OFFERED = [
  'physiotherapy',
  'sports massage',
  'strength training',
  'running (Fit2Run)',
  'nutrition plans',
];

const changeForm: Outgoing = {
  kind: 'form',
  form: 'change',
  body: TEXT.changeBody,
  cta: TEXT.changeCta,
};

/** The booking form, with words that suit who is asking. */
function bookForm(body: string = TEXT.bookBody): Outgoing {
  return { kind: 'form', form: 'booking', body, cta: TEXT.bookCta };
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
        body: TEXT.services(OFFERED),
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

  if (pressed === 'menu.book' || intent === 'book') return { say: [bookForm()] };
  if (pressed === 'menu.change' || intent === 'change') {
    return client.upcoming > 0
      ? { say: [changeForm] }
      : { say: [{ kind: 'text', body: TEXT.nothingToChange }, bookForm()] };
  }
  if (pressed === 'menu.talk' || intent === 'person') return handOff(context);
  if (pressed === 'menu.prices')
    return { say: [factAnswer('prices', context) ?? clientMenu(context, false)] };
  if (intent === 'balance') return { say: [clientMenu(context, false)] };
  const fact = factAnswer(intent, context);
  if (fact) return { say: [fact] };
  if (intent === 'unknown' && content.type === 'text') {
    return { say: [{ kind: 'text', body: TEXT.unknown }, clientMenu(context, false)] };
  }
  return { say: [clientMenu(context, true)] };
}

function handOff(context: BotContext): Decision {
  return { say: [{ kind: 'text', body: context.settings['bot.handoff_line'] }], handOff: true };
}

/** What a new person can do next, as buttons. */
function newPersonMenu(body: string): Outgoing {
  return { kind: 'buttons', body, buttons: [...TEXT.newMenu] };
}

/**
 * Someone who is not a client yet. No questions first: the welcome itself carries the booking
 * form, which asks for the branch, the service, a time and a name. A person who came from an ad
 * hears about that ad, and the form opens on the service the ad was for.
 */
function decideForNewPerson(context: BotContext, content: InboundContent): Decision {
  const pressed = content.type === 'button' || content.type === 'list' ? content.id : null;
  const text = content.type === 'text' ? content.text : null;
  const intent = text ? withHint(intentOf(text), context) : 'unknown';
  const greeted = context.step !== null;

  if (pressed === 'menu.talk' || intent === 'person') return handOff(context);
  if (pressed === 'menu.book' || intent === 'book') {
    return { say: [bookForm()], ...(greeted ? {} : { step: { greeted: true } }) };
  }
  const fact =
    pressed === 'menu.prices' ? factAnswer('prices', context) : factAnswer(intent, context);

  if (!greeted) {
    // The welcome is its own message: while a form is a draft, WhatsApp replaces the words on
    // the form's message with its own test line. A question in the first message is answered
    // between the two.
    const welcome: Outgoing = {
      kind: 'text',
      body: TEXT.welcome(first(context.displayName) || null, context.adName),
    };
    const say: Outgoing[] = fact
      ? [welcome, fact, bookForm(TEXT.bookAfterAnswer)]
      : [welcome, bookForm(TEXT.bookFirstVisit)];
    return { say, step: { greeted: true } };
  }
  if (fact)
    return { say: [fact, ...(intent === 'thanks' ? [] : [newPersonMenu(TEXT.anythingElse)])] };
  return { say: [newPersonMenu(TEXT.unknown)] };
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
