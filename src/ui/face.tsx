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

/** One of six colours, always the same for the same name, so people are easy to tell apart. */
function hueOf(name: string): string {
  let sum = 0;
  for (const char of name) sum = (sum * 31 + char.charCodeAt(0)) % 997;
  return `h${sum % 6}`;
}

/** A round badge with a person's initials. `tone` colours it by service; otherwise by name. */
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
    <span
      className={['face', tone ?? hueOf(name), big ? 'big' : ''].filter(Boolean).join(' ')}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
