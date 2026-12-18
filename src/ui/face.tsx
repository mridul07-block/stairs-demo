/** The first letters of a name. */
export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

/** A round badge with a person's initials. `tone` colours it by service. */
export function Face({
  name,
  tone,
  big,
}: {
  name: string;
  tone?: 'phy' | 'str' | 'mas';
  big?: boolean;
}) {
  return (
    <span className={['face', tone, big ? 'big' : ''].filter(Boolean).join(' ')} aria-hidden="true">
      {initials(name)}
    </span>
  );
}
