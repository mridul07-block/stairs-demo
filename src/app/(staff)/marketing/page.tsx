import type { Metadata } from 'next';
import { requireAction } from '@/modules/access';
import { Coming } from '@/ui/coming';
import { PageHead } from '@/ui/page-head';

export const metadata: Metadata = { title: 'Marketing' };

export default async function Page() {
  await requireAction('marketing.view');
  return (
    <>
      <PageHead title="Marketing" sub="What the ads cost and what they sold" />
      <Coming what="The path from first chat to paid, and what each ad cost and sold." step="7" />
    </>
  );
}
