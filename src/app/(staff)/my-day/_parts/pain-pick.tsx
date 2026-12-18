'use client';

const SCORES = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10] as const;

/**
 * Pain from 0 to 10 as eleven big buttons, easier to hit than a slider. With `clearable`, a tap
 * on the chosen number takes it away again (a coach's note may have no pain score).
 */
export function PainPick({
  value,
  onChange,
  label,
  clearable = false,
}: {
  value: number | null;
  onChange: (value: number | null) => void;
  label: string;
  clearable?: boolean;
}) {
  return (
    <div className="pain-pick" role="group" aria-label={label}>
      {SCORES.map((score) => (
        <button
          key={score}
          type="button"
          aria-pressed={value === score}
          onClick={() => {
            onChange(clearable && value === score ? null : score);
          }}
        >
          {score}
        </button>
      ))}
    </div>
  );
}
