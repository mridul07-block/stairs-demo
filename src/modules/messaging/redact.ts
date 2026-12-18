/**
 * Takes names, phone numbers and other identifying bits out of a message before any of it may be
 * shown to an AI model. It errs on the side of removing too much: a lost word costs one worse
 * guess, a leaked name breaks a promise.
 */

const HIDDEN = '[hidden]';
const LONGEST = 400;
/** Words after which people give their name. */
const LEADS = ['my name is', "my name's", 'i am', "i'm", 'im', 'this is', 'myself', 'name'];
/** A given name is at most this many words. */
const NAME_WORDS = 3;

const lettersOf = (word: string): string => word.replace(/^[^\p{L}]+|[^\p{L}]+$/gu, '');
const endOf = (word: string): string => /[^\p{L}]+$/u.exec(word)?.[0] ?? '';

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
 * could be a phone or a card number, the capitalised words after "my name is" and the like, and
 * every word of the name WhatsApp shows for the person.
 */
export function redact(text: string, displayName?: string | null): string {
  const cleaned = text
    .slice(0, LONGEST * 4)
    .replace(/\S+@\S+\.\S+/g, HIDDEN)
    .replace(/\bhttps?:\/\/\S+/gi, HIDDEN)
    .replace(/[+(]?\d[\d\s().-]{5,}\d/g, HIDDEN)
    .replace(/\s+/g, ' ')
    .trim();
  const shown = new Set(
    (displayName ?? '')
      .split(/\s+/)
      .map((word) => lettersOf(word).toLowerCase())
      .filter((word) => word.length >= 3),
  );

  const out: string[] = [];
  let toHide = 0;
  for (const word of cleaned.split(' ')) {
    const letters = lettersOf(word);
    const end = endOf(word);
    if (toHide > 0 && /^\p{Lu}/u.test(letters)) {
      // Part of a given name. The first word becomes the mark; the rest just disappear.
      if (toHide === NAME_WORDS) out.push(`${HIDDEN}${end}`);
      else out[out.length - 1] = `${HIDDEN}${end}`;
      toHide = end ? 0 : toHide - 1;
      continue;
    }
    toHide = 0;
    out.push(shown.has(letters.toLowerCase()) ? word.replace(letters, HIDDEN) : word);
    if (leadsToName(out)) toHide = NAME_WORDS;
  }
  return out.join(' ').slice(0, LONGEST);
}
