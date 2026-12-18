import type { Metadata } from 'next';
import { greeting, istLongDate } from '@/lib/ist';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'Home' };

export default async function HomePage() {
  await requireAction('home.view');
  const now = new Date();
  return (
    <>
      <PageHead title={greeting(now)} sub={istLongDate(now)} />
      <Coming
        what="Money at risk, how today is going, the money charts and one suggested move."
        step="8"
      />
    </>
  );
}
