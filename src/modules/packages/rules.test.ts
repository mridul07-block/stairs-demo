import { describe, expect, it } from 'vitest';
import { resolveSettings } from '@/modules/settings';
import { cancelOutcome, noShowOutcome, packagePrice, pricingWarnings } from './rules';

const settings = resolveSettings({});
const startsAt = new Date('2026-12-20T05:00:00Z');
const hoursBefore = (hours: number) => new Date(startsAt.getTime() - hours * 3_600_000);

describe('cancelling', () => {
  it('in time: the session comes back and nothing is charged', () => {
    expect(
      cancelOutcome({ startsAt, now: hoursBefore(30), senior: false, hasPackage: true, settings }),
    ).toEqual({ late: false, feePaise: 0, credit: 'release' });
  });

  it('exactly at the notice period still counts as in time', () => {
    expect(
      cancelOutcome({ startsAt, now: hoursBefore(24), senior: false, hasPackage: true, settings })
        .late,
    ).toBe(false);
  });

  it('late: the session comes back and ₹600 is charged', () => {
    expect(
      cancelOutcome({ startsAt, now: hoursBefore(3), senior: false, hasPackage: true, settings }),
    ).toEqual({ late: true, feePaise: 60_000, credit: 'release' });
  });

  it('late with the senior consultant: ₹1,200', () => {
    expect(
      cancelOutcome({ startsAt, now: hoursBefore(3), senior: true, hasPackage: true, settings })
        .feePaise,
    ).toBe(120_000);
  });

  it('late without a package: the fee, and no session to give back', () => {
    expect(
      cancelOutcome({ startsAt, now: hoursBefore(3), senior: false, hasPackage: false, settings }),
    ).toEqual({ late: true, feePaise: 60_000, credit: 'none' });
  });

  it('follows the settings when STAIRS changes them', () => {
    const strict = resolveSettings({
      'cancel.notice_hours': 48,
      'cancel.late_releases_credit': false,
      'fee.late_cancel_paise': 0,
    });
    expect(
      cancelOutcome({
        startsAt,
        now: hoursBefore(30),
        senior: false,
        hasPackage: true,
        settings: strict,
      }),
    ).toEqual({ late: true, feePaise: 0, credit: 'use' });
  });
});

describe('a no-show', () => {
  it('uses the session and charges nothing, as STAIRS does today', () => {
    expect(noShowOutcome({ hasPackage: true, settings })).toEqual({
      late: false,
      feePaise: 0,
      credit: 'use',
    });
  });

  it('can give the session back and charge a fee instead', () => {
    const other = resolveSettings({ 'no_show.uses_credit': false, 'fee.no_show_paise': 50_000 });
    expect(noShowOutcome({ hasPackage: true, settings: other })).toEqual({
      late: false,
      feePaise: 50_000,
      credit: 'release',
    });
  });
});

describe('prices', () => {
  it('adds up the lines of a package', () => {
    const fit2run = [420_000, 720_000, 1_200_000, 720_000, 1_440_000].map((linePricePaise) => ({
      linePricePaise,
    }));
    expect(packagePrice(fit2run)).toBe(4_500_000);
  });

  const type = (id: string, family: string, familySize: number, rupees: number) => ({
    id,
    name: id,
    family,
    familySize,
    pricePaise: rupees * 100,
  });

  it('finds the three oddities in their own price list', () => {
    const warnings = pricingWarnings([
      type('all-3', 'all', 3, 45_000),
      type('all-6', 'all', 6, 91_600),
      type('run-3', 'run', 3, 4_200),
      type('run-6', 'run', 6, 8_400),
      type('run-12', 'run', 12, 16_800),
      type('food-3', 'food', 3, 18_000),
      type('food-6', 'food', 6, 38_000),
      type('online-12', 'online', 12, 4_500),
      type('online-36', 'online', 36, 12_500),
    ]);
    expect(warnings.get('all-6')).toBe('Costs ₹1,600 more than buying "all-3" twice');
    expect(warnings.get('food-6')).toBe('Costs ₹2,000 more than buying "food-3" twice');
    expect(warnings.get('run-6')).toBe('No saving over buying "run-3" twice');
    expect(warnings.get('run-12')).toBe('No saving over buying "run-6" twice');
    expect(warnings.has('online-36')).toBe(false);
    expect(warnings.has('all-3')).toBe(false);
  });

  it('says nothing about packages that stand alone', () => {
    expect(
      pricingWarnings([{ id: 'a', name: 'a', family: null, familySize: null, pricePaise: 1 }]).size,
    ).toBe(0);
  });
});
