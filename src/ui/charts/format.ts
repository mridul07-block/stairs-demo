/* Words for the numbers on a chart. Money always comes in as whole paise. */

const PAISE = 100;
const LAKH = 100_000 * PAISE;
const CRORE = 10_000_000 * PAISE;

const grouped = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const two = (n: number): string => String(n).padStart(2, '0');
/** "2.50" becomes "2.5" and "20.0" becomes "20". */
const trim = (text: string): string => String(Number(text));

/** A count with Indian grouping: 123456 is "1,23,456". */
export function whole(n: number): string {
  return grouped.format(Math.round(n) + 0);
}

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

/** Paise as a short label over a column: "₹24.8 L". */
export function lakhShort(paise: number, places = 1): string {
  return `₹${(paise / LAKH).toFixed(places)} L`;
}

/** Paise as a label beside an axis: "0", "₹40,000", "₹2.5 L", "₹1.5 Cr". */
export function axisRupees(paise: number): string {
  const all = Math.round(paise);
  if (all === 0) return '0';
  if (Math.abs(all) >= CRORE) return `₹${trim((all / CRORE).toFixed(2))} Cr`;
  if (Math.abs(all) >= LAKH) return `₹${trim((all / LAKH).toFixed(2))} L`;
  return rupees(all);
}

/** An hour of the day as a clock time: 10.5 is "10:30 am", 13 is "1:00 pm". */
export function clock(hour: number): string {
  const minutes = Math.round(hour * 60);
  const h = Math.floor(minutes / 60) % 24;
  return `${((h + 11) % 12) + 1}:${two(minutes % 60)} ${h < 12 ? 'am' : 'pm'}`;
}

/** The short form for a row of hours: "9 am", "1 pm". */
export function hourLabel(hour: number): string {
  return clock(hour).replace(':00', '');
}
