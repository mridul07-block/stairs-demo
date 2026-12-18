import type { Metadata, Viewport } from 'next';
import { Geist } from 'next/font/google';
import type { ReactNode } from 'react';
import { ensureDayPlayer } from '@/modules/jobs';
import '@/ui/styles/index.css';

/**
 * Geist: made for dense product screens, with the rupee sign and same-width digits for money
 * columns. The rupee sign is in the latin-ext part of the font, so both parts are loaded.
 */
const font = Geist({ subsets: ['latin', 'latin-ext'], variable: '--font-geist', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'STAIRS', template: '%s · STAIRS' },
  description: 'Clinic and studio software demo with sample data.',
  robots: { index: false, follow: false },
};

export const viewport: Viewport = { width: 'device-width', initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  // Demo only, and only when switched on: keeps the sample day moving (see `ensureDayPlayer`).
  ensureDayPlayer();
  return (
    <html lang="en-IN" className={font.variable}>
      <body>{children}</body>
    </html>
  );
}
