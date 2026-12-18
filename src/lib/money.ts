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
