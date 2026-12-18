/**
 * Free times, as pure arithmetic on minutes since midnight in India. A person is free where their
 * working hours are not covered by leave, a visit, or a time someone else is in the middle of
 * booking.
 */
export interface Span {
  startMin: number;
  endMin: number;
}

/** Every start time at which a visit of `durationMin` fits, on the booking grid. */
export function freeStarts(input: {
  /** Working hours on that day. */
  windows: readonly Span[];
  /** Visits, leave and other people's holds. */
  busy: readonly Span[];
  durationMin: number;
  /** Visits start every so many minutes: 15, 30 or 60. */
  gridMin: number;
  /** Nothing earlier than this is offered, for example "now" on today's calendar. */
  notBeforeMin?: number;
}): number[] {
  const { durationMin, gridMin } = input;
  const from = input.notBeforeMin ?? 0;
  const starts: number[] = [];
  for (const window of input.windows) {
    const first = Math.ceil(Math.max(window.startMin, from) / gridMin) * gridMin;
    for (let start = first; start + durationMin <= window.endMin; start += gridMin) {
      const end = start + durationMin;
      if (!input.busy.some((span) => span.startMin < end && span.endMin > start)) {
        starts.push(start);
      }
    }
  }
  return [...new Set(starts)].sort((a, b) => a - b);
}

/** True when the whole visit sits inside one stretch of working hours. */
export function insideWindows(windows: readonly Span[], visit: Span): boolean {
  return windows.some(
    (window) => window.startMin <= visit.startMin && window.endMin >= visit.endMin,
  );
}

/**
 * The free times worth showing on a calendar column: one per stretch of `durationMin`, so an
 * empty afternoon reads as "2 pm, 3 pm, 4 pm" and not as a wall of half hours.
 */
export function spacedStarts(starts: readonly number[], durationMin: number): number[] {
  const shown: number[] = [];
  for (const start of starts) {
    const last = shown.at(-1);
    if (last === undefined || start >= last + durationMin) shown.push(start);
  }
  return shown;
}
