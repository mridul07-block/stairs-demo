import type { ReactNode } from 'react';

/** The title of a screen, one line under it, and anything that sits on the right. */
export function PageHead({
  title,
  sub,
  side,
}: {
  title: string;
  sub?: ReactNode;
  side?: ReactNode;
}) {
  return (
    <header className="head">
      <div>
        <h1>{title}</h1>
        {sub ? <p>{sub}</p> : null}
      </div>
      {side ? <div className="side">{side}</div> : null}
    </header>
  );
}
