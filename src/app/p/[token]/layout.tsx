import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Logo } from '@/ui/logo';

/**
 * A client's own page, opened from a private link. No sign-in and no staff menu. The address
 * holds a secret, so it is never passed on to another site and never listed by a search engine:
 * next.config.ts sends `Referrer-Policy: same-origin`, `X-Robots-Tag` and `Cache-Control:
 * private, no-store` for everything under /p/, and the tags below say the same in the page.
 */
export const metadata: Metadata = {
  title: 'Your page',
  robots: { index: false, follow: false, nocache: true },
  referrer: 'same-origin',
};

export default function ClientPageLayout({ children }: { children: ReactNode }) {
  return (
    <div className="cp">
      <header className="cp-top">
        <Logo />
      </header>
      <main className="cp-main">{children}</main>
      <p className="cp-foot">Demo, sample data</p>
    </div>
  );
}
