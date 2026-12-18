import type { Settings } from '@/modules/settings';

/**
 * The money rules, as pure functions: what a cancellation or a no-show does to the session and
 * what fee it brings, what a package costs, and which prices in a price list look wrong. Every
 * figure comes from the settings; nothing here is a constant.
 */

export interface Outcome {
  /** Inside the notice period. Always false for a no-show. */
  late: boolean;
  /** What is charged, in paise. 0 means no fee. */
  feePaise: number;
  /** What happens to the held session: given back, used up, or there was none. */
  credit: 'release' | 'use' | 'none';
}

type CancelRules = Pick<
  Settings,
  | 'cancel.notice_hours'
  | 'cancel.late_releases_credit'
  | 'fee.late_cancel_paise'
  | 'fee.late_cancel_senior_paise'
>;

/** Cancelling or moving a visit. In time: the session comes back and nothing is charged. */
export function cancelOutcome(input: {
  startsAt: Date;
  now: Date;
  /** The visit is with the senior consultant, whose late fee is higher. */
  senior: boolean;
  hasPackage: boolean;
  settings: CancelRules;
}): Outcome {
  const { settings } = input;
  const noticeMs = input.startsAt.getTime() - input.now.getTime();
  const late = noticeMs < settings['cancel.notice_hours'] * 3_600_000;
  if (!late) return { late, feePaise: 0, credit: input.hasPackage ? 'release' : 'none' };
  return {
    late,
    feePaise: input.senior
      ? settings['fee.late_cancel_senior_paise']
      : settings['fee.late_cancel_paise'],
    credit: !input.hasPackage
      ? 'none'
      : settings['cancel.late_releases_credit']
        ? 'release'
        : 'use',
  };
}

/** The client did not come. */
export function noShowOutcome(input: {
  hasPackage: boolean;
  settings: Pick<Settings, 'no_show.uses_credit' | 'fee.no_show_paise'>;
}): Outcome {
  return {
    late: false,
    feePaise: input.settings['fee.no_show_paise'],
    credit: !input.hasPackage ? 'none' : input.settings['no_show.uses_credit'] ? 'use' : 'release',
  };
}

/** A package costs the sum of its lines. Nobody types the total. */
export function packagePrice(lines: readonly { linePricePaise: number }[]): number {
  return lines.reduce((sum, line) => sum + line.linePricePaise, 0);
}

export interface PricedType {
  id: string;
  name: string;
  family: string | null;
  familySize: number | null;
  pricePaise: number;
}

/**
 * Compares packages that are the same thing in different sizes. A bigger one should never cost
 * more per month or per session than a smaller one, and usually should cost a little less.
 * Returns one plain sentence per package that needs a look.
 */
export function pricingWarnings(types: readonly PricedType[]): Map<string, string> {
  const found = new Map<string, string>();
  const families = new Map<string, PricedType[]>();
  for (const type of types) {
    if (!type.family || !type.familySize) continue;
    families.set(type.family, [...(families.get(type.family) ?? []), type]);
  }
  const rupees = (paise: number) => `₹${Math.round(paise / 100).toLocaleString('en-IN')}`;
  for (const members of families.values()) {
    const sorted = [...members].sort((a, b) => (a.familySize ?? 0) - (b.familySize ?? 0));
    for (const [index, big] of sorted.entries()) {
      // Compare with the nearest smaller size that divides evenly, so the sentence is checkable.
      const small = sorted
        .slice(0, index)
        .reverse()
        .find((item) => (big.familySize ?? 0) % (item.familySize ?? 1) === 0);
      if (!small?.familySize || !big.familySize) continue;
      const times = big.familySize / small.familySize;
      const extra = big.pricePaise - small.pricePaise * times;
      const smallName = `"${small.name}"`;
      const count = times === 2 ? 'twice' : `${times} times`;
      if (extra > 0) {
        found.set(big.id, `Costs ${rupees(extra)} more than buying ${smallName} ${count}`);
      } else if (extra === 0) {
        found.set(big.id, `No saving over buying ${smallName} ${count}`);
      }
    }
  }
  return found;
}
