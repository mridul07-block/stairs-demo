/** Money is kept in whole paise. ₹1 is 100 paise. */

/** For example ₹45,000, or ₹1,499.50 when there are paise. Indian digit grouping. */
export function rupees(paise: number): string {
  const whole = paise % 100 === 0;
  return `₹${(paise / 100).toLocaleString('en-IN', {
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  })}`;
}

/** For example "₹7.5 lakh" for large round figures on charts. */
export function lakh(paise: number): string {
  const value = paise / 100 / 100_000;
  return `₹${value.toLocaleString('en-IN', { maximumFractionDigits: value < 10 ? 1 : 0 })} lakh`;
}

export function toPaise(rupeeAmount: number): number {
  return Math.round(rupeeAmount * 100);
}

/**
 * Rupees as a person types them ("600", "1,499.50", "₹ 600") in whole paise, or null when it is
 * not an amount. Never negative, never more than two decimals.
 */
export function paiseFromTyped(typed: string): number | null {
  const [rupeePart = '', paisePart, ...more] = typed.replace(/[₹,\s]/g, '').split('.');
  if (more.length > 0 || !/^\d{1,9}$/.test(rupeePart)) return null;
  if (paisePart !== undefined && !/^\d{1,2}$/.test(paisePart)) return null;
  return toPaise(Number(`${rupeePart}.${paisePart ?? '0'}`));
}
