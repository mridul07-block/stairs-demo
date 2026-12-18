import type { Metadata } from 'next';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'My figures' };

export default async function Page() {
  await requireAction('my_figures.view');
  return (
    <>
      <PageHead title="My figures" sub="Your own numbers, beside the branch average" />
      <Coming what="Your hours booked, clients who came, and who booked again." step="7" />
    </>
  );
}
