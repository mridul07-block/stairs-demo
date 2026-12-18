import { describe, expect, it } from 'vitest';
import { lakh, paiseFromTyped, rupees, toPaise } from './money';

describe('money', () => {
  it('writes rupees with Indian grouping and no paise unless there are some', () => {
    expect(rupees(4_500_000)).toBe('₹45,000');
    expect(rupees(12_345_678_00)).toBe('₹1,23,45,678');
    expect(rupees(149_950)).toBe('₹1,499.50');
    expect(rupees(0)).toBe('₹0');
  });

  it('shortens large figures to lakh and crore, and leaves small ones alone', () => {
    expect(lakh(75_000_000)).toBe('₹7.5 lakh');
    expect(lakh(1_240_000_000)).toBe('₹1.24 crore');
    expect(lakh(4_500_000)).toBe('₹45,000');
  });

  it('turns rupees into whole paise', () => {
    expect(toPaise(1499.5)).toBe(149950);
  });

  it('reads rupees as a person types them', () => {
    expect(paiseFromTyped('600')).toBe(60_000);
    expect(paiseFromTyped('₹ 1,499.50')).toBe(149_950);
    expect(paiseFromTyped('0')).toBe(0);
    expect(paiseFromTyped('')).toBeNull();
    expect(paiseFromTyped('-5')).toBeNull();
    expect(paiseFromTyped('12.345')).toBeNull();
    expect(paiseFromTyped('a lot')).toBeNull();
  });
});
