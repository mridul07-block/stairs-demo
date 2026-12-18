import type { Metadata, Viewport } from 'next';
import { Wix_Madefor_Text } from 'next/font/google';
import type { ReactNode } from 'react';
import { ensureDayPlayer } from '@/modules/jobs';
import '@/ui/styles/index.css';

/** Their website's font has no rupee sign; this one does. */
const font = Wix_Madefor_Text({ subsets: ['latin'], variable: '--font-wix', display: 'swap' });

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
