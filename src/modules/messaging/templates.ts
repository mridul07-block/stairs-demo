import type { Outgoing } from './outgoing';

/**
 * The messages we send on our own, outside a conversation: WhatsApp only allows those as
 * templates it has approved. This list is what `pnpm whatsapp:setup` registers with Meta, and
 * what the app fills in. `{{1}}`, `{{2}}`… are the values, in order.
 */
export const TEMPLATES = {
  visit_reminder: {
    metaName: 'stairs_visit_reminder',
    category: 'UTILITY',
    body: 'Hi {{1}}, a reminder of your {{2}} at STAIRS {{3}}, {{4}}, with {{5}}. Need to change it? Reply here and we will help.',
    example: ['Arjun', 'physiotherapy', 'Koramangala', 'tomorrow at 10:30 am', 'Kavya'],
  },
  sessions_low: {
    metaName: 'stairs_sessions_low',
    category: 'UTILITY',
    body: 'Hi {{1}}, you have {{2}} left in your package at STAIRS. Reply here to book your next visit, or to ask about renewing.',
    example: ['Arjun', '2 physiotherapy sessions'],
  },
  package_ending: {
    metaName: 'stairs_package_ending',
    category: 'UTILITY',
    body: 'Hi {{1}}, your package at STAIRS ends on {{2}} and you still have {{3}} to use. Reply here and we will find you a time.',
    example: ['Arjun', '31 Dec', '3 physiotherapy sessions'],
  },
  missed_you: {
    metaName: 'stairs_missed_you',
    category: 'MARKETING',
    body: 'Hi {{1}}, we have not seen you at STAIRS for a while, and you still have {{2}} in your package. Reply here to book a time that suits you.',
    example: ['Arjun', '4 physiotherapy sessions'],
  },
  day_summary: {
    metaName: 'stairs_day_summary',
    category: 'UTILITY',
    body: 'STAIRS today, {{1}}: {{2}} visits done, {{3}} missed, {{4}} collected. {{5}} new enquiries, {{6}} waiting for a reply. Tomorrow: {{7}} visits booked.',
    example: ['Fri 18 Dec', '212', '9', '₹1,84,000', '14', '2', '198'],
  },
} as const;

export type TemplateKey = keyof typeof TEMPLATES;
export const TEMPLATE_KEYS = Object.keys(TEMPLATES) as TemplateKey[];
export const TEMPLATE_LANGUAGE = 'en';

/** The template's text with its values put in. */
export function filled(key: TemplateKey, values: readonly string[]): string {
  return TEMPLATES[key].body.replace(/\{\{(\d+)\}\}/g, (_, index: string) => {
    return values[Number(index) - 1] ?? '';
  });
}

/**
 * The message to send. Inside the 24 hours after someone last wrote, WhatsApp accepts plain text,
 * which needs no approval; outside it, only the template.
 */
export function timedMessage(
  key: TemplateKey,
  values: readonly string[],
  insideWindow: boolean,
): Outgoing {
  const body = filled(key, values);
  if (insideWindow) return { kind: 'text', body };
  return {
    kind: 'template',
    key,
    metaName: TEMPLATES[key].metaName,
    language: TEMPLATE_LANGUAGE,
    // WhatsApp refuses line breaks and long runs of spaces inside a value.
    values: values.map((value) => value.replace(/\s+/g, ' ').trim()),
    body,
  };
}
