import type { Suggestion } from '@/modules/capacity';

/**
 * The forecast's one suggestion, with the sums behind it a tap away. The Team screen and Home
 * both show it, so the words and the working are written once, here.
 */
export function SuggestedMove({
  advice,
  targetPct,
  live = false,
}: {
  advice: Suggestion;
  /** How full a branch should be, in per cent: the figure the working was done with. */
  targetPct: number;
  /** True where the suggestion changes while the page is open, so it is read out again. */
  live?: boolean;
}) {
  return (
    <>
      <div className="advice" aria-live={live ? 'polite' : undefined}>
        <p>
          <strong>{advice.say}</strong> {advice.why}
        </p>
      </div>
      {advice.working.length > 0 ? (
        <details className="working">
          <summary>Show the working</summary>
          <ul>
            {advice.working.map((line) => (
              <li key={line}>{line}</li>
            ))}
          </ul>
          <p className="note">
            Hours needed are what is already booked, plus what usually still gets booked in a week,
            plus the clients a change in leads would bring. People needed are hours needed ÷ (one
            person’s hours × {targetPct}%).
          </p>
        </details>
      ) : null}
    </>
  );
}
