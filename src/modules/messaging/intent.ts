/**
 * What a typed message is about, picked from a fixed list. Plain word matching: no names, numbers
 * or message text ever leave the server for this. Urgent words are checked first, before
 * anything else looks at the message.
 */

export const INTENTS = [
  'book',
  'change',
  'balance',
  'hours',
  'prices',
  'where',
  'services',
  'person',
  'thanks',
  'greeting',
  'unknown',
] as const;
export type Intent = (typeof INTENTS)[number];

function plain(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** True when the message holds one of the urgent words or phrases (a comma-separated setting). */
export function isUrgent(text: string, words: string): boolean {
  const said = ` ${plain(text)} `;
  return words
    .split(',')
    .map((word) => plain(word))
    .filter((word) => word.length > 2)
    .some((word) => said.includes(` ${word} `));
}

/** In order: the first group with a matching word wins. Longer, surer phrases come first. */
const RULES: readonly (readonly [Intent, readonly string[]])[] = [
  [
    'change',
    [
      'reschedule',
      'cancel',
      'postpone',
      'move my',
      'change my',
      'another time',
      'different time',
      "can't come",
      'cannot come',
      "can't make",
      'cannot make',
      'running late',
    ],
  ],
  [
    'person',
    [
      'speak to',
      'talk to',
      'call me',
      'human',
      'real person',
      'someone call',
      'front desk',
      'receptionist',
      'complaint',
    ],
  ],
  [
    'balance',
    [
      'how many sessions',
      'sessions left',
      'sessions do i have',
      'my balance',
      'my package',
      'expire',
      'expiry',
      'valid till',
      'valid until',
    ],
  ],
  [
    'book',
    ['book', 'appointment', 'slot', 'come in', 'visit', 'schedule', 'available', 'availability'],
  ],
  [
    'prices',
    [
      'price',
      'prices',
      'cost',
      'costs',
      'charge',
      'charges',
      'fee',
      'fees',
      'how much',
      'rate',
      'rates',
      'package',
      'packages',
    ],
  ],
  [
    'where',
    ['where', 'address', 'location', 'located', 'branch', 'branches', 'directions', 'map', 'near'],
  ],
  [
    'hours',
    ['open', 'opening', 'close', 'closing', 'timing', 'timings', 'hours', 'sunday', 'what time'],
  ],
  [
    'services',
    [
      'services',
      'treat',
      'treatment',
      'treatments',
      'offer',
      'physio',
      'physiotherapy',
      'massage',
      'strength',
      'running',
      'nutrition',
      'fit2run',
    ],
  ],
  ['thanks', ['thanks', 'thank you', 'thank u', 'thx', 'great', 'ok', 'okay', 'perfect', 'cool']],
  [
    'greeting',
    [
      'hi',
      'hello',
      'hey',
      'hii',
      'namaste',
      'good morning',
      'good afternoon',
      'good evening',
      'start',
      'menu',
    ],
  ],
];

export function intentOf(text: string): Intent {
  const said = ` ${plain(text)} `;
  for (const [intent, words] of RULES) {
    if (
      words.some(
        (word) => said.includes(` ${word} `) || (word.includes(' ') && said.includes(word)),
      )
    ) {
      return intent;
    }
  }
  return 'unknown';
}

/** "Yes" or "no" typed in place of pressing a button. */
export function yesNo(text: string): boolean | null {
  const said = plain(text);
  if (/^(y|yes|yeah|yep|ya|haan|ha|i have|been before)\b/.test(said)) return true;
  if (/^(n|no|nope|nah|never|first time|not yet)\b/.test(said)) return false;
  return null;
}

/** The demo's stand-in for an ad click: a short code in the first message, e.g. "(ref: FIT2RUN)". */
export function adCodeIn(text: string): string | null {
  const found = /\bref[:\s-]+([a-z0-9-]{3,24})\b/i.exec(text);
  return found?.[1] ? found[1].toUpperCase() : null;
}

/**
 * The service an ad's campaign sells, matched on a shared word of four letters or more:
 * "Physiotherapy, Bengaluru" finds "Physiotherapy", "Massage" finds "Sports massage".
 */
export function serviceForCampaign(
  campaignName: string,
  services: readonly { id: string; title: string }[],
): string | undefined {
  const words = campaignName.toLowerCase().match(/[a-z0-9]{4,}/g) ?? [];
  return services.find((item) => words.some((word) => item.title.toLowerCase().includes(word)))?.id;
}
