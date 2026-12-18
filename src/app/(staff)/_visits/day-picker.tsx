'use client';

import { useRouter, useSearchParams } from 'next/navigation';

/** The day shown, as a date field: choosing another day goes there. */
export function DayPicker({ day, today, path }: { day: string; today: string; path: string }) {
  const router = useRouter();
  const params = useSearchParams();
  return (
    <label className="day-pick">
      <span className="sr">Day</span>
      <input
        type="date"
        value={day}
        onChange={(event) => {
          const chosen = event.target.value;
          if (!/^\d{4}-\d{2}-\d{2}$/.test(chosen)) return;
          const next = new URLSearchParams(params);
          for (const key of ['visit', 'book', 'move', 'at', 'ask']) next.delete(key);
          if (chosen === today) next.delete('day');
          else next.set('day', chosen);
          const query = next.toString();
          router.push(query ? `${path}?${query}` : path);
        }}
      />
    </label>
  );
}
