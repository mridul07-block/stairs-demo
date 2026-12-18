/** Money is kept in whole paise. ₹1 is 100 paise. */

const PAISE = 100;
const LAKH = 100_000 * PAISE;
const CRORE = 10_000_000 * PAISE;

const grouped = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const two = (n: number): string => String(n).padStart(2, '0');
/** "2.50" becomes "2.5" and "20.0" becomes "20". */
const trim = (text: string): string => String(Number(text));

/** Paise as rupees: 4500000 is "₹45,000". Paise are shown only when there are some. */
export function rupees(paise: number): string {
  const all = Math.round(paise);
  const size = Math.abs(all);
  const odd = size % PAISE;
  return `${all < 0 ? '-' : ''}₹${grouped.format((size - odd) / PAISE)}${odd ? `.${two(odd)}` : ''}`;
}

/** Paise in words for a headline: "₹19.8 lakh", "₹1.25 crore". Under a lakh it is plain rupees. */
export function lakh(paise: number): string {
  const all = Math.round(paise);
  if (all < 0) return `-${lakh(-all)}`;
  // Ten lakh and more is read to one decimal place, so 99.96 lakh would read as "100 lakh".
  const tenths = Math.round(all / (LAKH / 10));
  if (all >= CRORE || tenths >= 1000) {
    const hundredths = Math.round(all / (CRORE / 100));
    return `₹${Math.floor(hundredths / 100)}.${two(hundredths % 100)} crore`;
  }
  if (all >= 10 * LAKH) return `₹${trim(`${Math.floor(tenths / 10)}.${tenths % 10}`)} lakh`;
  if (all >= LAKH) {
    const hundredths = Math.round(all / (LAKH / 100));
    return `₹${trim(`${Math.floor(hundredths / 100)}.${two(hundredths % 100)}`)} lakh`;
  }
  return rupees(Math.round(all / PAISE) * PAISE);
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
