import type { Outgoing } from './outgoing';

/**
 * The messages we send on our own, outside a conversation: WhatsApp only allows those as
 * templates it has approved. This list is what `pnpm whatsapp:setup` registers with Meta, and
 * what the app fills in. `{{1}}`, `{{2}}`… are the values, in order.
 */
export const TEMPLATES = {
  visit_reminder: {
    metaName: 'stairs_visit_reminder_v2',
    category: 'UTILITY',
    body: 'Hi {{1}}, this is a reminder of your {{2}} visit at STAIRS {{3}} 📅\n\n*{{4}}* with {{5}}.\n\nPlease arrive 10 minutes early, in comfortable clothes. Need to change the time? Just reply to this message.',
    example: ['Arjun', 'physiotherapy', 'Koramangala', 'tomorrow at 10:30 am', 'Kavya'],
  },
  sessions_low: {
    metaName: 'stairs_sessions_low_v2',
    category: 'UTILITY',
    body: 'Hi {{1}}, a quick update on your STAIRS package: you have *{{2}}* left.\n\nReply to this message whenever you would like to book your next visit.',
    example: ['Arjun', '2 physiotherapy sessions'],
  },
  package_ending: {
    metaName: 'stairs_package_ending_v2',
    category: 'UTILITY',
    body: 'Hi {{1}}, your STAIRS package ends on *{{2}}*, and you still have {{3}} to use.\n\nReply to this message and we will find a time that suits you.',
    example: ['Arjun', '31 Dec', '3 physiotherapy sessions'],
  },
  missed_you: {
    metaName: 'stairs_missed_you_v2',
    category: 'MARKETING',
    body: 'Hi {{1}} 👋 It has been a while since we last saw you at STAIRS, and you still have {{2}} in your package.\n\nOur team would be glad to check in on your progress. Reply to this message to book a time that suits you.',
    example: ['Arjun', '4 physiotherapy sessions'],
  },
  day_summary: {
    metaName: 'stairs_day_summary_v2',
    category: 'UTILITY',
    body: '📊 *STAIRS today, {{1}}*\n\n✅ Visits done: {{2}}\n❌ Missed: {{3}}\n💳 Collected: {{4}}\n📥 New enquiries: {{5}} ({{6}} awaiting a reply)\n📅 Booked for tomorrow: {{7}}\n\nHave a good evening.',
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
