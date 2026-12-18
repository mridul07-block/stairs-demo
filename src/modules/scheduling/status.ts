/**
 * How a visit is shown. Plain file: the server and the browser both read it.
 * "late" and "fresh" are not stored; they are worked out from the clock and how it was booked.
 */
export const SHOWN = {
  done: 'Finished',
  now: 'In session',
  here: 'Arrived',
  late: 'Late',
  booked: 'Booked',
  fresh: 'New on WhatsApp',
  missed: 'Cancelled',
  noshow: 'Did not come',
} as const;

export type Shown = keyof typeof SHOWN;

/** The colour family of a service. The name is always written beside the colour. */
export type Tone = 'phy' | 'str' | 'mas' | 'run';

export const TONE_OF: Record<string, Tone> = {
  physio: 'phy',
  strength: 'str',
  massage: 'mas',
  running: 'run',
  nutrition: 'run',
};

export type Step = 'arrive' | 'start' | 'finish' | 'no_show';

/** The one next thing the desk does with a visit, and what the button says. */
export function nextStep(shown: Shown): { step: Step; label: string } | null {
  if (shown === 'booked' || shown === 'fresh' || shown === 'late') {
    return { step: 'arrive', label: 'Check in' };
  }
  if (shown === 'here') return { step: 'start', label: 'Start' };
  if (shown === 'now') return { step: 'finish', label: 'Finish' };
  return null;
}

/** Minutes after the start before a visit that has not been checked in is shown as late. */
export const LATE_AFTER_MIN = 10;

export function shownStatus(
  visit: { status: string; source: string; startsAt: Date; createdAt: Date },
  now: Date,
): Shown {
  switch (visit.status) {
    case 'done':
      return 'done';
    case 'in_session':
      return 'now';
    case 'arrived':
      return 'here';
    case 'cancelled':
      return 'missed';
    case 'no_show':
      return 'noshow';
    default:
      if (visit.startsAt.getTime() + LATE_AFTER_MIN * 60_000 < now.getTime()) return 'late';
      if (visit.source === 'whatsapp' && now.getTime() - visit.createdAt.getTime() < 86_400_000) {
        return 'fresh';
      }
      return 'booked';
  }
}
