import { describe, expect, it } from 'vitest';
import { axisRupees, clock, hourLabel, lakh, lakhShort, rupees, whole } from './format';

describe('rupees', () => {
  it('reads whole paise as rupees, grouped the Indian way', () => {
    expect(rupees(4_500_000)).toBe('₹45,000');
    expect(rupees(184_000_000)).toBe('₹18,40,000');
    expect(rupees(1_234_567_800)).toBe('₹1,23,45,678');
    expect(rupees(60_000)).toBe('₹600');
  });

  it('shows paise only when there are some', () => {
    expect(rupees(4_500_050)).toBe('₹45,000.50');
    expect(rupees(105)).toBe('₹1.05');
    expect(rupees(5)).toBe('₹0.05');
    expect(rupees(100)).toBe('₹1');
  });

  it('handles nothing and money owed back', () => {
    expect(rupees(0)).toBe('₹0');
    expect(rupees(-60_000)).toBe('-₹600');
    expect(rupees(-60_050)).toBe('-₹600.50');
  });

  it('rounds a part of a paisa away', () => {
    expect(rupees(4_500_000.4)).toBe('₹45,000');
    expect(rupees(99.6)).toBe('₹1');
  });
});

describe('lakh', () => {
  it('writes a lakh or more in lakh, without trailing zeros', () => {
    expect(lakh(10_000_000)).toBe('₹1 lakh');
    expect(lakh(67_400_000)).toBe('₹6.74 lakh');
    expect(lakh(25_000_000)).toBe('₹2.5 lakh');
  });

  it('keeps one decimal place from ten lakh up', () => {
    expect(lakh(198_460_000)).toBe('₹19.8 lakh');
    expect(lakh(200_000_000)).toBe('₹20 lakh');
    expect(lakh(100_000_000)).toBe('₹10 lakh');
  });

  it('writes a crore or more in crore, to two places', () => {
    expect(lakh(1_000_000_000)).toBe('₹1.00 crore');
    expect(lakh(1_563_000_000)).toBe('₹1.56 crore');
  });

  it('never says "100 lakh"', () => {
    expect(lakh(999_600_000)).toBe('₹1.00 crore');
    expect(lakh(999_400_000)).toBe('₹99.9 lakh');
  });

  it('writes less than a lakh as whole rupees', () => {
    expect(lakh(9_999_900)).toBe('₹99,999');
    expect(lakh(4_500_049)).toBe('₹45,000');
    expect(lakh(0)).toBe('₹0');
  });

  it('keeps the sign', () => {
    expect(lakh(-25_000_000)).toBe('-₹2.5 lakh');
  });
});

describe('short labels', () => {
  it('writes a column label in lakh to one place', () => {
    expect(lakhShort(248_000_000)).toBe('₹24.8 L');
    expect(lakhShort(250_000_000)).toBe('₹25.0 L');
    expect(lakhShort(250_000_000, 0)).toBe('₹25 L');
  });

  it('writes an axis label in the largest unit that fits', () => {
    expect(axisRupees(0)).toBe('0');
    expect(axisRupees(4_000_000)).toBe('₹40,000');
    expect(axisRupees(25_000_000)).toBe('₹2.5 L');
    expect(axisRupees(50_000_000)).toBe('₹5 L');
    expect(axisRupees(3_500_000_000)).toBe('₹3.5 Cr');
  });
});

describe('whole', () => {
  it('groups a count the Indian way and drops the fraction', () => {
    expect(whole(2960)).toBe('2,960');
    expect(whole(123_456)).toBe('1,23,456');
    expect(whole(61)).toBe('61');
    expect(whole(7.6)).toBe('8');
  });

  it('writes nothing as 0, never as -0', () => {
    expect(whole(0)).toBe('0');
    expect(whole(-0.2)).toBe('0');
  });
});

describe('clock', () => {
  it('reads an hour of the day as a clock time', () => {
    expect(clock(9)).toBe('9:00 am');
    expect(clock(10.5)).toBe('10:30 am');
    expect(clock(12)).toBe('12:00 pm');
    expect(clock(13.25)).toBe('1:15 pm');
    expect(clock(0)).toBe('12:00 am');
    expect(clock(17.75)).toBe('5:45 pm');
  });

  it('shortens a whole hour for a row of hours', () => {
    expect(hourLabel(9)).toBe('9 am');
    expect(hourLabel(12)).toBe('12 pm');
    expect(hourLabel(17)).toBe('5 pm');
  });
});
