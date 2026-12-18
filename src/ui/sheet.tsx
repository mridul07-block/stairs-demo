'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useRef, type ReactNode } from 'react';
import { Icon } from './icon';

/**
 * The panel that slides in from the right for one visit, one booking, one sale. It is opened by
 * an address (for example ?visit=...), so the Back button closes it and a link can point at it.
 * `closeHref` is the same page without the panel.
 */
export function Sheet({
  title,
  closeHref,
  children,
}: {
  title: string;
  closeHref: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const close = useRef<HTMLAnchorElement>(null);
  useEffect(() => {
    close.current?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') router.replace(closeHref, { scroll: false });
    };
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('keydown', onKey);
    };
  }, [closeHref, router]);
  return (
    <>
      <Link
        className="scrim sheet-scrim"
        href={closeHref}
        scroll={false}
        replace
        aria-hidden
        tabIndex={-1}
      />
      <aside className="sheet" role="dialog" aria-label={title}>
        <div className="sheet-head">
          <h2>{title}</h2>
          <Link
            ref={close}
            className="round"
            href={closeHref}
            scroll={false}
            replace
            aria-label="Close"
          >
            <Icon name="close" />
          </Link>
        </div>
        <div className="sheet-body">{children}</div>
      </aside>
    </>
  );
}
