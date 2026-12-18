import { isKnownWord } from './vocabulary';

/**
 * Takes names, phone numbers and other identifying bits out of a message before any of it may be
 * shown to an AI model. It works the safe way round: only everyday words on our own list
 * (vocabulary.ts) are let through, and every other word is hidden. So a name is removed whether
 * or not it has a capital letter and wherever it stands in the sentence. It errs on the side of
 * removing too much: a lost word costs one worse guess, a leaked name breaks a promise.
 */

const HIDDEN = '[hidden]';
const LONGEST = 400;
/** Words after which people give their name. */
const LEADS = [
  'my name is',
  "my name's",
  'i am',
  "i'm",
  'im',
  'this is',
  'myself',
  'name',
  'mera naam',
  'naam',
];
/** A given name is at most this many words. */
const NAME_WORDS = 3;
/** What may follow a number and stay: "6 pm", "24th", "10 mins", "5k". */
const AFTER_NUMBER = new Set(['am', 'pm', 'st', 'nd', 'rd', 'th', 'k', 'km', 'kg', 'min', 'mins']);

const lettersOf = (word: string): string => word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
const endOf = (word: string): string => /[^\p{L}\]]+$/u.exec(word)?.[0] ?? '';

/** True when the words so far end with "my name is" or the like. */
function leadsToName(sofar: readonly string[]): boolean {
  const tail = sofar
    .slice(-3)
    .join(' ')
    .toLowerCase()
    .replace(/[:,-]+$/, '');
  return LEADS.some((lead) => tail === lead || tail.endsWith(` ${lead}`));
}

/**
 * The message with identifying parts replaced: web and email addresses, any run of digits that
 * could be a phone or a card number, every word of the name WhatsApp shows for the person, any
 * capitalised word after "my name is" and the like, and every word that is not on the list of
 * everyday words. Words hidden side by side leave one mark.
 */
export function redact(text: string, displayName?: string | null): string {
  const cleaned = text
    .slice(0, LONGEST * 4)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/\S+@\S+\.\S+/g, HIDDEN)
    .replace(/\bhttps?:\/\/\S+/gi, HIDDEN)
    .replace(/[+(]?\d[\d\s().-]{5,}\d/g, HIDDEN)
    // "pain/stiffness" is two words, not one unknown one.
    .replace(/[/|]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const shown = new Set(
    (displayName ?? '')
      .split(/\s+/)
      .map((word) => lettersOf(word).toLowerCase())
      .filter((word) => word.length >= 3),
  );

  const out: string[] = [];
  /** How many more capitalised words may still be part of a name just announced. */
  let nameLeft = 0;
  const hide = (end: string) => {
    // Next to a mark with nothing between them, this word joins it.
    if (out.at(-1) === HIDDEN) out[out.length - 1] = `${HIDDEN}${end}`;
    else out.push(`${HIDDEN}${end}`);
  };

  for (const word of cleaned.split(' ')) {
    if (word.includes(HIDDEN)) {
      hide(endOf(word));
      nameLeft = 0;
      continue;
    }
    const letters = lettersOf(word);
    const end = endOf(word);
    if (letters === '') {
      // A bare number or a mark such as "-": nothing to identify anyone by.
      out.push(word);
      nameLeft = 0;
      continue;
    }
    const afterNumber = /^\d/.test(word) && AFTER_NUMBER.has(letters.toLowerCase());
    const inName = nameLeft > 0 && /^\p{Lu}/u.test(letters);
    if (inName || shown.has(letters.toLowerCase()) || !(afterNumber || isKnownWord(letters))) {
      hide(end);
      nameLeft = inName && !end ? nameLeft - 1 : 0;
      continue;
    }
    out.push(word);
    nameLeft = leadsToName(out) ? NAME_WORDS : 0;
  }
  return out.join(' ').slice(0, LONGEST);
}
