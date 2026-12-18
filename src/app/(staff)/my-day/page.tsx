import type { Metadata } from 'next';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'My day' };

export default async function Page() {
  await requireAction('my_day.view');
  return (
    <>
      <PageHead title="My day" sub="Your clients today" />
      <Coming
        what="Your own clients for today, each with their form summary and any warning sign."
        step="6"
      />
    </>
  );
}
