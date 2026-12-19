import type { ReactNode } from 'react';

/** A link, *bold* or _italic_, as WhatsApp reads them. A link is matched first, so a "_" inside one stays. */
const PIECE = /(https?:\/\/\S+)|\*([^*\n]+)\*|_([^_\n]+)_/g;

/**
 * A WhatsApp message as the person sees it on their phone: *bold* and _italic_ drawn, links
 * clickable. Everything else is plain text; nothing is read as HTML.
 */
export function WaText({
  text,
  linkClass,
  sameFrame = false,
}: {
  text: string;
  linkClass?: string;
  /** Open links in the same frame (the demo showcase's phone) instead of a new tab. */
  sameFrame?: boolean;
}) {
  const out: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(PIECE)) {
    const at = match.index;
    if (at > last) out.push(text.slice(last, at));
    const [whole, link, bold, italic] = match;
    if (link) {
      out.push(
        <a
          key={at}
          className={linkClass}
          href={link}
          target={sameFrame ? '_self' : '_blank'}
          rel="noopener noreferrer"
        >
          {link}
        </a>,
      );
    } else if (bold) {
      out.push(<strong key={at}>{bold}</strong>);
    } else if (italic) {
      out.push(<em key={at}>{italic}</em>);
    }
    last = at + whole.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}
