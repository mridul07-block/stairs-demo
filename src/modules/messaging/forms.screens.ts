/**
 * The screens of the two WhatsApp forms, with the names of the values each one is given. The
 * server builds its answers to this list, and the files in `whatsapp/flows` declare the same
 * names, so the two cannot drift apart unnoticed.
 */
const ERROR = ['error', 'has_error'] as const;

const WHEN = [
  'heading',
  'days',
  'day',
  'times',
  'has_times',
  'no_times',
  'none_note',
  ...ERROR,
] as const;
const WHO = ['heading', 'people', 'person', ...ERROR] as const;

export const BOOKING_SCREENS = {
  WHAT: ['branches', 'branch', 'services', 'service', 'ask_name', 'name', ...ERROR],
  WHEN,
  WHO,
  CONFIRM: ['what', 'where', 'when', 'who', 'pay', 'rule', ...ERROR],
} as const;

export const CHANGE_SCREENS = {
  PICK: ['visits', 'visit', 'has_visits', 'no_visits', 'none_note', 'doings', 'doing', ...ERROR],
  CANCEL: ['summary', 'cost', 'late', ...ERROR],
  WHEN,
  WHO,
  MOVE_CONFIRM: ['what', 'was', 'becomes', 'cost', 'late', ...ERROR],
} as const;
